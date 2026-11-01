import { PerspectiveCamera } from "three";
import { expect, test } from "vitest";
import { districtToIsland, island } from "@/content/island";
import { projects } from "@/content/projects";
import { buildProjectIsland } from "@/scene/ports/islands";
import {
  courseToHarbour,
  islandFocus,
  islandToWorld,
  screenFovOf,
  toWorld,
  viewPosition,
  worldToIsland,
} from "./archipelago";
import { JOURNEY_END_U, ROUTE_LENGTH, routePose } from "./route";

// The project island (owner, 2026-10-30): ONE island, ONE harbour, four districts; her one voyage ends at the berth.
const built = buildProjectIsland();
const ground = (x: number, z: number) => built.terrain.height(x, z);

// Its build time: scene/ports/islandBuild.perf.ts (run on its own after the unit suite).

test("one island, beyond the journey: the film's stretch never comes near its coast", () => {
  for (let u = 0; u <= JOURNEY_END_U + 40 / ROUTE_LENGTH; u += 5 / ROUTE_LENGTH) {
    const p = routePose(u);
    const [x, z] = worldToIsland(p.x, p.z);
    expect(Math.hypot(x, z)).toBeGreaterThan(island.radius * 1.3);
    expect(ground(x, z)).toBeLessThan(-8);
  }
});

test("her voyage from the journey's end to the berth lies in open water, clear of the pier and breakwaters", () => {
  const start = routePose(JOURNEY_END_U);
  const course = courseToHarbour(start);
  const first = course.pose(0);
  expect(Math.hypot(first.x - start.x, first.z - start.z)).toBeLessThan(0.5); // from where she lies: no jump
  for (let u = 0; u <= 1; u += 0.005) {
    const p = course.pose(u);
    const [x, z] = worldToIsland(p.x, p.z);
    expect(ground(x, z)).toBeLessThan(-2.5); // her draft and then some
    if (z > -500) expect(Math.abs(x - island.harbour.berth[0])).toBeLessThan(45); // through the mouth (heads at ±56)
  }
  const end = course.pose(1);
  const [bx, bz] = worldToIsland(end.x, end.z);
  expect(Math.hypot(bx - island.harbour.berth[0], bz - island.harbour.berth[1])).toBeLessThan(0.5);
  expect(bx).toBeGreaterThan(10); // alongside the pier (its edge at x 5), not on it
  // Docked, her bow points up the harbour at the island.
  const [ax, az] = worldToIsland(
    ...(toWorld(0, 0).map((v, i) => v + (i ? Math.cos(end.yaw) : Math.sin(end.yaw))) as [number, number]),
  );
  expect(az - worldToIsland(...toWorld(0, 0))[1]).toBeGreaterThan(0.95);
  expect(Math.abs(ax - worldToIsland(...toWorld(0, 0))[0])).toBeLessThan(0.3);
});

test("four districts on land, each on its own ground, apart from one another and from the harbour", () => {
  const { districts, harbour } = island;
  for (const [i, d] of districts.entries()) {
    expect(ground(...d.at)).toBeGreaterThan(0.5);
    expect(Math.hypot(d.at[0] - harbour.plaza[0], d.at[1] - harbour.plaza[1])).toBeGreaterThan(150);
    for (const e of districts.slice(i + 1))
      expect(Math.hypot(d.at[0] - e.at[0], d.at[1] - e.at[1])).toBeGreaterThan(250);
    // Every checkpoint stands on land and presents a verified feature of its project.
    const project = projects.find((p) => p.id === d.project)!;
    for (const cp of d.checkpoints) {
      expect(ground(...districtToIsland(d, ...cp.at))).toBeGreaterThan(0.5);
      expect(project.implemented[cp.feature]).toBeTruthy();
    }
    expect(new Set(d.checkpoints.map((c) => c.id)).size).toBe(d.checkpoints.length);
    expect(d.checkpoints.length).toBeGreaterThanOrEqual(3);
  }
});

test("the overview frames the whole island from over the harbour, on laptops and phones", () => {
  for (const aspect of [16 / 9, 9 / 19.5]) {
    const f = islandFocus(aspect);
    const cam = new PerspectiveCamera(screenFovOf(50, aspect), aspect, 1, 20000);
    cam.position.copy(viewPosition(f));
    cam.lookAt(f.centre);
    cam.updateMatrixWorld();
    for (let a = 0; a < 16; a++) {
      const [x, z] = islandToWorld(
        Math.cos((a / 8) * Math.PI) * island.radius * 0.9,
        Math.sin((a / 8) * Math.PI) * island.radius * 0.9,
      );
      const q = cam.position.clone().set(x, 0, z).project(cam);
      expect(Math.abs(q.x)).toBeLessThan(1);
      expect(Math.abs(q.y)).toBeLessThan(1);
    }
    const [, hz] = worldToIsland(cam.position.x, cam.position.z);
    expect(hz).toBeLessThan(-island.radius * 0.5); // from the harbour side, as she arrived
  }
});
