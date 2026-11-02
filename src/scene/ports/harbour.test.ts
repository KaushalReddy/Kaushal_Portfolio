import { expect, test } from "vitest";
import { island } from "@/content/island";
import { courseToHarbour, worldToIsland } from "@/experience/archipelago";
import { JOURNEY_END_U, routePose } from "@/experience/route";
import { HARBOUR, islandTerrain } from "./islands";

// The central harbour (owner Task 2): a berth sized to the ship, an unobstructed way in, no hull through anything.
// The ship, measured from the model: 3.4 m half-beam and 26 m at the waterline (z −13 … 13), keel 4.2 m down,
// 39.8 m bowsprit to taffrail (z −18.9 … 20.9), 9.5 m across the yards.
const HULL = { half: 3.4, z0: -13, z1: 13, keel: 4.2 };
const OVERALL = { z0: -18.9, z1: 20.9 };
const { terrain } = islandTerrain(island.radius, 5);

/** Points round her waterline footprint (every metre) at a pose (island-local x, z, heading along +z by yaw). */
function hull(x: number, z: number, yaw: number) {
  const pts: [number, number][] = [];
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const put = (lx: number, lz: number) => pts.push([x + lx * c + lz * s, z - lx * s + lz * c]);
  for (let lz = HULL.z0; lz <= HULL.z1; lz += 1) {
    put(-HULL.half, lz);
    put(HULL.half, lz);
  }
  return pts;
}
const inRect = ([x, z]: [number, number], r: { x0: number; x1: number; z0: number; z1: number }, pad = 0) =>
  x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;
const distToSegment = ([x, z]: [number, number], [ax, az]: [number, number], [bx, bz]: [number, number]) => {
  const vx = bx - ax;
  const vz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(x - ax - vx * t, z - az - vz * t);
};
/** The moored ships alongside the jetties (Dutch ship, waterline half-beam 3.4, ±12 m). */
const moored = HARBOUR.jetties.map((j) => {
  const x = (j.x0 + j.x1) / 2;
  const cx = x + (x < 0 ? 1 : -1) * (1.6 + 0.8 + 3.4);
  return { x0: cx - 3.4, x1: cx + 3.4, z0: -374, z1: -350 };
});
/** The harbour's own moored boats (waterline footprints, axis-aligned: they lie along or across z). */
const boats = HARBOUR.vessels.map((v) => {
  const along = Math.abs(Math.sin(v.yaw)) < 0.5; // length along z
  const [hx, hz] = along ? [v.half, v.len / 2] : [v.len / 2, v.half];
  return { x0: v.x - hx, x1: v.x + hx, z0: v.z - hz, z1: v.z + hz };
});
function clear(points: [number, number][]) {
  for (const p of points) {
    for (const b of boats) expect(inRect(p, b, 0.5)).toBe(false);
    expect(inRect(p, HARBOUR.pier, 0.3)).toBe(false);
    for (const j of HARBOUR.jetties) expect(inRect(p, j, 0.3)).toBe(false);
    for (const m of moored) expect(inRect(p, m, 0.5)).toBe(false);
    for (const arm of HARBOUR.arms)
      for (let i = 0; i < arm.length - 1; i++)
        expect(distToSegment(p, arm[i], arm[i + 1])).toBeGreaterThan(HARBOUR.armHalf);
    expect(terrain.height(p[0], p[1])).toBeLessThan(-HULL.keel - 2); // two metres under her keel
  }
}
const pose = (course: ReturnType<typeof courseToHarbour>, u: number) => {
  const p = course.pose(u);
  const [x, z] = worldToIsland(p.x, p.z);
  const [ax, az] = worldToIsland(p.x + Math.sin(p.yaw), p.z + Math.cos(p.yaw));
  return { x, z, yaw: Math.atan2(ax - x, az - z) };
};

test("the berth fits her: about a metre of fenders off the pier face, her length within the pier, clear of the quay", () => {
  const [bx, bz] = island.harbour.berth;
  const gap = bx - HULL.half - HARBOUR.pier.x1;
  expect(gap).toBeGreaterThan(0.6);
  expect(gap).toBeLessThan(1.6);
  expect(bz + HULL.z0).toBeGreaterThan(HARBOUR.pier.z0); // her waterline stern alongside the pier
  expect(bz + OVERALL.z1).toBeLessThan(HARBOUR.quayZ - 15); // her bowsprit well clear of the quay
  clear(hull(bx, bz, 0));
});

test("the way in is unobstructed: her hull never touches the pier, jetties, moored ships or breakwaters, in deep water", () => {
  const course = courseToHarbour(routePose(JOURNEY_END_U));
  for (let u = 0.6; u <= 1; u += 0.002) {
    const { x, z, yaw } = pose(course, u);
    clear(hull(x, z, yaw));
  }
  const end = pose(course, 1);
  expect(Math.abs(end.yaw)).toBeLessThan(0.03); // lying straight along the pier
}, 30_000); // 200 hull poses: under a second alone, yet past Vitest's 5 s default when the CPU is heavily shared

test("the harbour mouth is wide: at least three of her beams between the breakwater mounds", () => {
  const [a, b] = HARBOUR.arms.map((arm) => arm[arm.length - 1]);
  expect(Math.hypot(a[0] - b[0], a[1] - b[1]) - 2 * HARBOUR.armHalf).toBeGreaterThan(3 * 2 * HULL.half);
});

test("the harbour's boats lie in the water, clear of the piers, jetties and one another", () => {
  for (const [i, b] of boats.entries()) {
    expect(inRect([(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2], HARBOUR.pier, 0.3)).toBe(false);
    for (const j of HARBOUR.jetties)
      for (const c of [
        [b.x0, b.z0],
        [b.x1, b.z1],
        [b.x0, b.z1],
        [b.x1, b.z0],
      ] as [number, number][])
        expect(inRect(c, j, 0.2)).toBe(false);
    for (const o of boats.slice(i + 1))
      expect(b.x1 < o.x0 || o.x1 < b.x0 || b.z1 < o.z0 || o.z1 < b.z0).toBe(true);
    expect(terrain.height((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)).toBeLessThan(-2.5);
    expect(b.z1).toBeLessThan(HARBOUR.quayZ - 1); // not into the quay wall
  }
});
