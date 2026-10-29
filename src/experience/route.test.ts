import { expect, test } from "vitest";
import { journey } from "@/content/journey";
import {
  MILESTONES,
  ROUTE_LENGTH,
  STANDOFF,
  STATION_U,
  TRAVEL,
  comeAboutProfile,
  hermite,
  routePose,
  travelProfile,
} from "./route";

const DEG = Math.PI / 180;

test("the route starts where the ship lies at arrival, bow forward, and its stations run in order along it", () => {
  const start = routePose(0);
  expect(start.x).toBeCloseTo(0, 6);
  expect(start.z).toBeCloseTo(0, 6);
  expect(Math.abs(start.yaw)).toBeLessThan(5 * DEG); // bow +z, as the model lies
  expect(STATION_U.skills).toBe(0);
  expect(STATION_U.contact).toBeCloseTo(1, 6);
  expect(STATION_U.skills < STATION_U.journey && STATION_U.journey < STATION_U.projects).toBe(true);
  expect(STATION_U.projects < STATION_U.contact).toBe(true);
  expect(ROUTE_LENGTH).toBeGreaterThan(500);
});

test("progress is arc length: equal steps of u cover equal distances", () => {
  const N = 400;
  const steps: number[] = [];
  let prev = routePose(0);
  for (let i = 1; i <= N; i++) {
    const p = routePose(i / N);
    steps.push(Math.hypot(p.x - prev.x, p.z - prev.z));
    prev = { ...p };
  }
  const mean = ROUTE_LENGTH / N;
  for (const s of steps) expect(Math.abs(s - mean) / mean).toBeLessThan(0.02);
});

test("bends are gentle: the heading turns smoothly, never sharper than a 60 m radius", () => {
  const ds = 1; // metres
  const n = Math.floor(ROUTE_LENGTH / ds);
  let prev = routePose(0).yaw;
  for (let i = 1; i <= n; i++) {
    const yaw = routePose((i * ds) / ROUTE_LENGTH).yaw;
    const turn = Math.abs(Math.atan2(Math.sin(yaw - prev), Math.cos(yaw - prev)));
    expect(turn / ds).toBeLessThan(1 / 60); // curvature (rad/m) below 1/60 m
    prev = yaw;
  }
});

test("a passage eases to rest without running backwards, from rest or from the speed already under way", () => {
  for (const [distance, v0] of [
    [280, 0],
    [520, 0],
    [40, 0],
    [280, 20],
    [60, 40], // fast and short: the start speed is capped, never overshoots
  ]) {
    const { duration, ease } = travelProfile(distance, v0);
    expect(duration).toBeGreaterThanOrEqual(TRAVEL.minSeconds);
    expect(duration).toBeLessThanOrEqual(TRAVEL.maxSeconds);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBeCloseTo(1, 9);
    let prev = 0;
    for (let i = 1; i <= 200; i++) {
      const s = ease(i / 200);
      expect(s).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = s;
    }
    // Arrives at rest: the last step is far smaller than the average.
    expect((ease(1) - ease(0.995)) / 0.005).toBeLessThan(0.05);
    // Starts at the requested speed (unless capped to stay monotone).
    const startSpeed = ((ease(0.0001) / 0.0001) * distance) / duration;
    expect(startSpeed).toBeCloseTo(Math.min(v0, (3 * distance) / duration), 0);
  }
  expect(travelProfile(0).duration).toBe(0);
});

test("off the route: `side` is to starboard, and past either end the route runs on straight", () => {
  const at = routePose(0);
  expect(routePose(0, undefined, 10).x).toBeCloseTo(at.x - 10 * Math.cos(at.yaw), 6); // starboard is -x at yaw 0
  const back = routePose(-20 / ROUTE_LENGTH);
  expect(Math.hypot(back.x - at.x, back.z - at.z)).toBeCloseTo(20, 6);
  expect(back.yaw).toBeCloseTo(at.yaw, 9);
});

test("coming about eases from the speed under way to its own speed, never backwards", () => {
  for (const v0 of [0, 8, 25]) {
    const { duration, ease } = comeAboutProfile(v0);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBeCloseTo(1, 9);
    let prev = 0;
    for (let i = 1; i <= 200; i++) {
      expect(ease(i / 200)).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = ease(i / 200);
    }
    expect(duration).toBeGreaterThan(0);
  }
  expect(hermite(0, 1)(0.5)).toBeCloseTo(0.375, 9);
});

test("every journey entry has a marker, in content order along the journey stretch, a few ship lengths apart", () => {
  expect(MILESTONES.map((m) => m.id)).toEqual(journey.map((e) => e.id));
  expect(MILESTONES[0].u).toBeCloseTo(STATION_U.journey, 9);
  for (let i = 1; i < MILESTONES.length; i++) {
    expect((MILESTONES[i].u - MILESTONES[i - 1].u) * ROUTE_LENGTH).toBeGreaterThan(2 * STANDOFF);
  }
  expect(MILESTONES.at(-1)!.u).toBeLessThan(STATION_U.projects);
});
