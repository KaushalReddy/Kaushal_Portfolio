import { expect, test } from "vitest";
import { islandTerrain } from "./islands";

// The island's roads and paths (owner, 2026-10-30: roads that follow the land, no steps or walls of road): each meets
// the ground it joins at both ends and never climbs steeper than its kind allows.
const { roads } = islandTerrain(430, 5);
const LIMIT = { road: 0.12, path: 0.25, steps: 0.65 };

test("every road and path meets the ground at both ends and keeps to its gradient", () => {
  for (const r of roads) {
    const n = r.level.length - 1;
    const tol = r.kind === "road" ? 1.2 : 1.6; // a footpath may finish on a step up or down
    expect(Math.abs(r.level[0] - Math.max(1.5, r.ground[0]))).toBeLessThan(tol);
    expect(Math.abs(r.level[n] - Math.max(1.5, r.ground[n]))).toBeLessThan(tol);
    for (let i = 1; i <= n; i++)
      expect(Math.abs(r.level[i] - r.level[i - 1]) / 1.5).toBeLessThanOrEqual(LIMIT[r.kind] + 1e-6);
  }
}, 60_000);

test("a road never rides high on fill: wherever it would, it is carried on a bridge", () => {
  for (const r of roads)
    r.level.forEach((y, i) => {
      if (y - r.ground[i] > 4.5) expect(r.bridge[i]).toBe(1);
    });
}, 60_000);
