import { Vector3 } from "three";
import { beforeEach, expect, test } from "vitest";
import { ARRIVAL_CAMERA } from "@/experience/sequences/enteringHelm";
import {
  LOOK_LIMITS,
  ORBIT_PIVOT,
  creakFor,
  look,
  orbit,
  orbitAim,
  orbitAround,
  orbitFit,
  resetControls,
  spin,
} from "./controls";

const DEG = Math.PI / 180;
const frames = (n: number, f: (i: number) => void) => Array.from({ length: n }, (_, i) => f(i));
const elevation = (p: Vector3) => {
  const d = p.clone().sub(ORBIT_PIVOT);
  return Math.atan2(d.y, Math.hypot(d.x, d.z));
};
const pose = () => orbitAround(ARRIVAL_CAMERA.position, orbit.az, orbit.el, new Vector3());

beforeEach(resetControls);

test("orbit goes all the way round, clamps elevation to 5–40°, never zooms and never goes below the water", () => {
  const r0 = ARRIVAL_CAMERA.position.distanceTo(ORBIT_PIVOT);
  for (const [dx, dy] of [
    [5000, 5000],
    [-5000, -5000],
    [5000, -5000],
    [-5000, 5000],
  ]) {
    resetControls();
    orbit.grab();
    orbit.drag(dx, dy, 0.016, 900);
    orbit.release(false);
    frames(600, () => orbit.step(1 / 60, false));
    expect(Math.abs(orbit.az)).toBeGreaterThan(2 * Math.PI); // past a full turn: no azimuth limit
    const p = pose();
    expect(elevation(p)).toBeGreaterThanOrEqual(5 * DEG - 1e-6);
    expect(elevation(p)).toBeLessThanOrEqual(40 * DEG + 1e-6);
    expect(p.distanceTo(ORBIT_PIVOT)).toBeCloseTo(r0, 6); // no zoom
    expect(p.y).toBeGreaterThan(3); // well above the highest crests (~1.5 m)
  }
});

test("orbit coasts after release (inertia) but stops dead with reduced motion", () => {
  orbit.grab();
  frames(5, () => orbit.drag(-20, 0, 1 / 60, 900));
  orbit.release(false);
  const atRelease = orbit.targetAz;
  frames(30, () => orbit.step(1 / 60, false));
  expect(orbit.targetAz).toBeGreaterThan(atRelease + 0.05);

  resetControls();
  orbit.grab();
  frames(5, () => orbit.drag(-20, 0, 1 / 60, 900));
  orbit.release(true);
  const still = orbit.targetAz;
  orbit.step(1 / 60, true);
  expect(orbit.az).toBe(still); // no easing either
  frames(30, () => orbit.step(1 / 60, true));
  expect(orbit.az).toBe(still);
});

test("look-around stays within ±12° / ±6°, eases back to centre when idle, and is off with reduced motion", () => {
  look.point(1, -1); // far right, top
  frames(60, () => look.step(1 / 60, false));
  expect(look.yaw).toBeGreaterThan(0.9 * LOOK_LIMITS.yaw);
  expect(look.yaw).toBeLessThanOrEqual(LOOK_LIMITS.yaw);
  expect(look.pitch).toBeGreaterThan(0.9 * LOOK_LIMITS.pitch);
  look.drag(-10000, 10000, 400, 800); // touch: clamped too
  expect(Math.abs(look.targetYaw)).toBeLessThanOrEqual(LOOK_LIMITS.yaw);
  expect(Math.abs(look.targetPitch)).toBeLessThanOrEqual(LOOK_LIMITS.pitch);
  frames(300, () => look.step(1 / 60, false)); // 5 s without input
  expect(Math.abs(look.yaw)).toBeLessThan(0.01 * LOOK_LIMITS.yaw);

  look.point(1, 1);
  look.step(1 / 60, true);
  expect([look.yaw, look.pitch]).toEqual([0, 0]);
});

test("the gaze eases back to the helm when the mouse leaves the window, and never jolts when it comes back", () => {
  look.point(-1, 0); // looking left
  frames(120, () => look.step(1 / 60, false));
  look.leave();
  frames(180, () => look.step(1 / 60, false)); // 3 s away: back on the helm
  expect(look.yaw).toBeCloseTo(0, 3);
  // Re-entering at the edge leaps the target; the view starts from rest and stays gentle.
  look.point(1, 0);
  const speeds: number[] = [];
  frames(120, () => {
    const before = look.yaw;
    look.step(1 / 60, false);
    speeds.push(Math.abs(look.yaw - before) * 60);
  });
  // Ramps up from rest (exponential damping started at its peak speed: the jolt).
  expect(speeds[0]).toBeLessThan(0.25 * Math.max(...speeds));
  expect(Math.max(...speeds)).toBeLessThan(45 * DEG); // a 12° swing peaks well under 45°/s
  expect(look.yaw).toBeGreaterThan(0.9 * LOOK_LIMITS.yaw);
});

test("a wheel drag spins it with momentum, then it springs back to centre", () => {
  spin.grab(0);
  frames(10, (i) => spin.drag(-(i + 1) * 0.1, 1 / 60)); // clockwise on screen, 6 rad/s
  expect(spin.angle).toBeCloseTo(1, 6);
  spin.release(false);
  frames(30, () => spin.step(1 / 60, false));
  expect(spin.angle).toBeGreaterThan(1.2); // kept turning
  frames(900, () => spin.step(1 / 60, false));
  expect(Math.abs(spin.angle)).toBeLessThan(0.02);
});

test("reduced motion: the wheel follows the drag but has no momentum or overshoot", () => {
  spin.grab(0);
  frames(10, (i) => spin.drag(-(i + 1) * 0.1, 1 / 60));
  spin.release(true);
  let prev = spin.angle;
  frames(600, () => {
    spin.step(1 / 60, true);
    expect(spin.angle).toBeLessThanOrEqual(prev); // only ever eases back
    expect(spin.angle).toBeGreaterThanOrEqual(0); // never past centre
    prev = spin.angle;
  });
});

test("the keyboard mirror turns the wheel both ways, with and without reduced motion", () => {
  spin.turn(1, false);
  frames(20, () => spin.step(1 / 60, false));
  expect(spin.angle).toBeGreaterThan(0.3);
  resetControls();
  spin.turn(-1, true);
  expect(spin.angle).toBeLessThan(-0.3);
});

test("the creak follows the wheel's speed: silent at rest, louder and higher the faster it turns", () => {
  expect(creakFor(0).volume).toBe(0);
  const levels = [0.5, 1, 2, 4, 8].map(creakFor);
  for (let i = 1; i < levels.length; i++) {
    expect(levels[i].volume).toBeGreaterThan(levels[i - 1].volume);
    expect(levels[i].rate).toBeGreaterThanOrEqual(levels[i - 1].rate);
  }
  expect(creakFor(100).volume).toBeLessThanOrEqual(0.5); // capped: a hard spin is not a shriek
});

test("the glide unwinds the orbit the short way round", () => {
  orbit.grab();
  orbit.drag(-1700, 0, 1 / 60, 900); // 340° one way
  orbit.step(1 / 60, true);
  expect(orbit.take().az).toBeCloseTo(-(20 * Math.PI) / 180, 5);
});

test("orbit framing: unchanged on wide screens; on a phone one fixed distance that fits the ship side-on, aimed at its middle", () => {
  const width = (aspect: number, vfov: number) => Math.tan((vfov * DEG) / 2) * aspect;
  const phone = width(390 / 844, 70); // portrait widens the 45° FOV to 70° (CameraRig screenFov)
  const laptop = width(16 / 10, 45);
  expect(orbitFit(laptop)).toBe(1);
  const fit = orbitFit(phone);
  expect(fit).toBeGreaterThan(1.2);
  expect(fit).toBeLessThan(1.6);
  // Far enough out that the ship's full length (≈ 40 m with the bowsprit) spans no more than 80 % of the width.
  const distance = ARRIVAL_CAMERA.position.distanceTo(ORBIT_PIVOT) * fit;
  expect(40 / (2 * distance * phone)).toBeLessThanOrEqual(0.8 + 1e-9);
  // Aim: the arrival target on wide screens; the ship's middle (same height) when farther out.
  expect(orbitAim(ARRIVAL_CAMERA.target, 1, new Vector3()).equals(ARRIVAL_CAMERA.target)).toBe(true);
  const middle = orbitAim(ARRIVAL_CAMERA.target, fit, new Vector3());
  expect([middle.x, middle.y, middle.z]).toEqual([ORBIT_PIVOT.x, ARRIVAL_CAMERA.target.y, ORBIT_PIVOT.z]);
});
