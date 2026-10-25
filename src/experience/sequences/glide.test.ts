import { Vector3 } from "three";
import { describe, expect, test } from "vitest";
import { screenFov } from "@/scene/CameraRig";
import { ARRIVAL_ELEVATION, ORBIT_LIMITS, orbitFit, wrap } from "@/scene/controls";
import { HELM_CAMERA } from "./cameras";
import { deckHeight, floorAt, glideEase, glidePath, type GlideStart } from "./glide";

const DEG = Math.PI / 180;

// Start azimuths every 15° round the orbit (offsets from the default view) × three elevations (5°, the default 13°, 40°).
const ELEVATIONS = [ORBIT_LIMITS.minElevation, ARRIVAL_ELEVATION, ORBIT_LIMITS.maxElevation];
const STARTS: (GlideStart & { name: string })[] = [];
for (let deg = 0; deg < 360; deg += 15)
  for (const e of ELEVATIONS)
    STARTS.push({
      name: `orbit ${deg}° el ${(e / DEG).toFixed(0)}°`,
      az: wrap(deg * DEG),
      el: e - ARRIVAL_ELEVATION,
      vAz: 0,
      vEl: 0,
    });
// A phone in portrait: the orbit sits farther out where the ship turns broadside (controls.ts orbitFit).
const PHONE = 390 / 844;
const phoneWidth = Math.tan((screenFov(45, PHONE) * DEG) / 2) * PHONE;
for (let deg = 0; deg < 360; deg += 30)
  STARTS.push({
    name: `phone ${deg}°`,
    az: wrap(deg * DEG),
    el: 0,
    vAz: 0,
    vEl: 0,
    fit: orbitFit(wrap(deg * DEG), phoneWidth),
  });

/** The glide as the timeline plays it: 60 fps samples of position, view and dissolve. */
function play(start: GlideStart) {
  const path = glidePath(start);
  const { duration } = path;
  const ease = glideEase((path.speed0 * duration) / path.length);
  const frames = Math.round(duration * 60);
  return {
    path,
    duration,
    samples: Array.from({ length: frames + 1 }, (_, i) => {
      const p = ease(i / frames);
      return {
        p,
        position: path.point(p, new Vector3()),
        view: path.view(p, new Vector3()),
        dissolve: path.dissolve(p),
      };
    }),
  };
}
const runs = STARTS.map((s) => ({ start: s, ...play(s) }));
const HELM = HELM_CAMERA.position;
const HELM_VIEW = HELM_CAMERA.target.clone().sub(HELM).normalize();
/** Plan-view distance from the straight line start → helm. */
const offLine = (p: Vector3, a: Vector3) => {
  const dx = HELM.x - a.x;
  const dz = HELM.z - a.z;
  return Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) / Math.hypot(dx, dz);
};

describe.each(runs)("glide from $start.name", ({ path, duration, samples }) => {
  test("starts exactly at the start pose and view, ends exactly at the helm", () => {
    const startDir = path.start.target.clone().sub(path.start.position).normalize();
    expect(samples[0].position.distanceTo(path.start.position)).toBeLessThan(1e-6);
    expect(samples[0].view.angleTo(startDir)).toBeLessThan(1e-6);
    expect(samples.at(-1)!.position.distanceTo(HELM)).toBeLessThan(1e-6);
    expect(samples.at(-1)!.view.angleTo(HELM_VIEW)).toBeLessThan(1e-6);
  });

  test("flies the straight 3D line to the helm, lifted only by one smooth arc where it would go below the hull top", () => {
    const S = path.start.position;
    const lifts = samples.map((s) => {
      expect(offLine(s.position, S)).toBeLessThan(1e-6); // dead straight seen from above
      // Height above the straight line at the same plan distance.
      const f = Math.hypot(s.position.x - S.x, s.position.z - S.z) / Math.hypot(HELM.x - S.x, HELM.z - S.z);
      return s.position.y - (S.y + (HELM.y - S.y) * f);
    });
    if (path.arc === 0) for (const l of lifts) expect(Math.abs(l)).toBeLessThan(1e-6);
    for (const l of lifts) expect(l).toBeGreaterThan(-1e-6);
    // One hump: the lift rises, then falls, never up again.
    let falling = false;
    for (let i = 1; i < lifts.length; i++) {
      const d = lifts[i] - lifts[i - 1];
      if (d < -1e-6) falling = true;
      if (falling) expect(d).toBeLessThan(1e-6);
    }
  });

  test("never goes into the hull: always above the decks, bulwarks and stern castle", () => {
    for (const s of samples) {
      const { x, y, z } = s.position;
      // And above the crests (~1.5 m) off the ship.
      expect(y).toBeGreaterThan(Math.max(3, deckHeight(x, z) + 0.5));
    }
  });

  test("lifts only where the straight line itself would go into the hull", () => {
    if (path.arc === 0) return;
    const S = path.start.position;
    const p = new Vector3();
    let dips = false;
    for (let i = 0; i <= 400; i++) {
      p.lerpVectors(S, HELM, i / 400);
      if (p.y < floorAt(p.x, p.z) + 0.6) dips = true;
    }
    expect(dips).toBe(true);
  });

  test("moves without jumps or speed spikes", () => {
    const speeds = samples.slice(1).map((s, i) => s.position.distanceTo(samples[i].position) * 60);
    // Smoothstep timing: peak speed 1.5 L/T, peak acceleration 6 L/T²; anything well above is a spike.
    expect(Math.max(...speeds)).toBeLessThan(((1.5 * path.length) / duration) * 1.1);
    const accel = speeds.slice(1).map((v, i) => Math.abs(v - speeds[i]) * 60);
    expect(Math.max(...accel)).toBeLessThan(((6 * path.length) / duration ** 2) * 1.5);
  });

  test("the view turns smoothly (≤ 65°/s) and never nears the vertical (no flip, no roll)", () => {
    const rates = samples.slice(1).map((s, i) => (s.view.angleTo(samples[i].view) * 60) / DEG);
    expect(Math.max(...rates)).toBeLessThan(65);
    // Heading × pitch: no roll by construction; and well away from the vertical, CameraRig's lookAt cannot flip.
    for (const s of samples) expect(Math.abs(s.view.y)).toBeLessThan(Math.sin(65 * DEG));
  });

  test("keeps the horizon in frame: never more than 20° down after the first third", () => {
    for (const s of samples.slice(Math.round(samples.length / 3)))
      expect(Math.asin(s.view.y)).toBeGreaterThan(-20.5 * DEG);
  });

  test("the dissolve is off at both ends and changes smoothly", () => {
    expect(samples[0].dissolve).toBe(0);
    expect(samples.at(-1)!.dissolve).toBe(0);
    for (let i = 1; i < samples.length; i++)
      expect(Math.abs(samples[i].dissolve - samples[i - 1].dissolve)).toBeLessThan(0.1);
  });
});

test("report: duration, length and arc, per start", () => {
  const rows = runs.map(({ start, path, duration }) => {
    return `${start.name.padEnd(18)} ${duration.toFixed(2)} s  ${path.length.toFixed(0).padStart(3)} m  arc ${path.arc.toFixed(2)} m`;
  });
  console.info(rows.join("\n"));
  for (const { duration } of runs) {
    expect(duration).toBeGreaterThanOrEqual(3.5);
    expect(duration).toBeLessThanOrEqual(5);
  }
});

test("a coasting orbit hands its speed along the line to the glide (no jolt along it)", () => {
  const start: GlideStart = { az: 0.3, el: 0, vAz: 0.4, vEl: 0.1 };
  const { samples, path } = play(start);
  const v = samples[1].position.clone().sub(samples[0].position).multiplyScalar(60);
  expect(path.speed0).toBeGreaterThan(0);
  expect(v.length()).toBeGreaterThan(path.speed0 * 0.85);
  expect(v.length()).toBeLessThan(path.speed0 * 1.15);
});
