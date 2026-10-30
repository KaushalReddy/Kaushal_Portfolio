import { expect, test } from "vitest";
import { ROUTE_LENGTH, JOURNEY_END_U, STATION_U, hermite, routePose } from "./route";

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

test("past either end the route runs on straight", () => {
  const at = routePose(0);
  const back = routePose(-20 / ROUTE_LENGTH);
  expect(Math.hypot(back.x - at.x, back.z - at.z)).toBeCloseTo(20, 6);
  expect(back.yaw).toBeCloseTo(at.yaw, 9);
});

test("the eases she sails by never run backwards, whatever their end speeds", () => {
  for (const [a, b] of [
    [0, 0],
    [0, 1],
    [2, 0],
    [3, 3],
    [5, 1],
  ]) {
    const ease = hermite(a, b);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBeCloseTo(1, 9);
    let prev = 0;
    for (let i = 1; i <= 200; i++) {
      expect(ease(i / 200)).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = ease(i / 200);
    }
  }
  expect(hermite(0, 1)(0.5)).toBeCloseTo(0.375, 9);
});

test("the journey stretch runs from the journey station to well before the projects", () => {
  expect((JOURNEY_END_U - STATION_U.journey) * ROUTE_LENGTH).toBeGreaterThan(400);
  expect(JOURNEY_END_U).toBeLessThan(STATION_U.projects);
});
