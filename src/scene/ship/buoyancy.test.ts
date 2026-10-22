import { MathUtils } from "three";
import { expect, test } from "vitest";
import { STEPS } from "@/experience/quality";
import { heightAt } from "../ocean/waves";
import { fftHeightAt } from "../ocean/spectrum";
import { INERTIA, PROBES, poseFromHeights } from "./buoyancy";

const MAIN_DECK = 2.91; // lowest deck surface in the model (ship-local y)
const KEEL = -2.41;

// World height of a ship-local point under pitch (about x) and roll (about z), small-angle exact enough at < 5°.
const worldY = (x: number, y: number, z: number, p: { y: number; pitch: number; roll: number }) =>
  p.y + y - z * Math.sin(p.pitch) + x * Math.sin(p.roll);

type Sea = (x: number, z: number, t: number) => number;

/** Runs the frame loop's damping over `seconds`, with the target pose `lag` seconds late (GPU readback latency). */
function sweep(sea: Sea, seconds: number, dt: number, lag: number) {
  const target = (t: number) => poseFromHeights(PROBES.map(([x, z]) => sea(x, z, t)));
  const pose = { ...target(0) };
  let minFreeboard = Infinity;
  for (let t = 0; t < seconds; t += dt) {
    const next = target(Math.max(0, t - lag));
    pose.y = MathUtils.damp(pose.y, next.y, INERTIA, dt);
    pose.pitch = MathUtils.damp(pose.pitch, next.pitch, INERTIA, dt);
    pose.roll = MathUtils.damp(pose.roll, next.roll, INERTIA, dt);
    for (const z of [-12, -6, 0, 6, 12]) {
      for (const x of [-4, 4])
        minFreeboard = Math.min(minFreeboard, worldY(x, MAIN_DECK, z, pose) - sea(x, z, t));
      expect(worldY(0, KEEL, z, pose)).toBeLessThan(sea(0, z, t));
    }
    expect(Math.abs(pose.pitch)).toBeLessThan(MathUtils.degToRad(5));
    expect(Math.abs(pose.roll)).toBeLessThan(MathUtils.degToRad(5));
  }
  return minFreeboard;
}

test.each([...new Set(STEPS.map((s) => s.waves))])(
  "Gerstner sea, %i displaced waves: deck stays dry and the keel stays wet",
  (waves) => {
    const minFreeboard = sweep((x, z, t) => heightAt(x, z, t, waves), 120, 1 / 30, 0);
    process.stderr.write(`\nGerstner sea: min freeboard ${minFreeboard.toFixed(2)} m\n`);
    expect(minFreeboard).toBeGreaterThan(0);
  },
  15_000, // ~0.5 s alone; the default 5 s was exceeded once beside the FFT sweep in a loaded full run
);

test("FFT sea (GPU heights up to 0.4 s late: measured 0.17–0.32 s with the 30 Hz sim and readback every 4th frame): deck stays dry and the keel stays wet", () => {
  const minFreeboard = sweep(fftHeightAt, 30, 1 / 10, 0.4);
  process.stderr.write(`\nFFT sea: min freeboard ${minFreeboard.toFixed(2)} m\n`);
  expect(minFreeboard).toBeGreaterThan(0);
}, 120_000);
