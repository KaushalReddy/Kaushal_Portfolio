import { MathUtils } from "three";
import { expect, test } from "vitest";
import { PROFILES } from "@/experience/quality";
import { heightAt } from "../ocean/waves";
import { INERTIA, targetPose } from "./buoyancy";

const MAIN_DECK = 2.91; // lowest deck surface in the model (ship-local y)
const KEEL = -2.41;

// World height of a ship-local point under pitch (about x) and roll (about z), small-angle exact enough at < 5°.
const worldY = (x: number, y: number, z: number, p: { y: number; pitch: number; roll: number }) =>
  p.y + y - z * Math.sin(p.pitch) + x * Math.sin(p.roll);

test.each(Object.entries(PROFILES))(
  "%s profile: hull never takes water over the deck or lifts its keel",
  (_, profile) => {
    const pose = { ...targetPose(0, profile.waves) };
    let minFreeboard = Infinity;
    for (let t = 0; t < 120; t += 1 / 30) {
      // Same damping as the frame loop.
      const target = targetPose(t, profile.waves);
      pose.y = MathUtils.damp(pose.y, target.y, INERTIA, 1 / 30);
      pose.pitch = MathUtils.damp(pose.pitch, target.pitch, INERTIA, 1 / 30);
      pose.roll = MathUtils.damp(pose.roll, target.roll, INERTIA, 1 / 30);
      for (const z of [-12, -6, 0, 6, 12])
        for (const x of [-4, 4]) {
          minFreeboard = Math.min(
            minFreeboard,
            worldY(x, MAIN_DECK, z, pose) - heightAt(x, z, t, profile.waves),
          );
          expect(worldY(0, KEEL, z, pose)).toBeLessThan(heightAt(0, z, t, profile.waves));
        }
      expect(Math.abs(pose.pitch)).toBeLessThan(MathUtils.degToRad(5));
      expect(Math.abs(pose.roll)).toBeLessThan(MathUtils.degToRad(5));
    }
    expect(minFreeboard).toBeGreaterThan(0); // measured ≈ 0.1 m at the waist with DRAFT 1.8
  },
);
