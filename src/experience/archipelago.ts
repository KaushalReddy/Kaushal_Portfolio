import { PerspectiveCamera, Vector3 } from "three";
import { districtToIsland, island, type Checkpoint, type District } from "@/content/island";
import { ARCHIPELAGO_AT, ROUTE_LENGTH, createPath, routePose } from "./route";

// Where the project island lies in the world (docs/PLAN.md Phase 6), the one voyage into its harbour, and the camera
// poses round it. Pure (no React, no GSAP): unit-tested. The frame sits on the route ARCHIPELAGO_AT metres in, facing
// along it: x to port (left of a ship sailing on), z ahead. The island's own axes are the frame's, moved to its centre.
// Everything here is fixed world geometry: the same on every visit.

const origin = routePose(ARCHIPELAGO_AT / ROUTE_LENGTH);
const c = Math.cos(origin.yaw);
const s = Math.sin(origin.yaw);
/** The frame's heading (yaw: 0 = +z, positive towards +x). */
export const FRAME_YAW = origin.yaw;
/** The frame in the world, for shaders: origin x, z and the cosine and sine of its heading. */
export const FRAME = { x: origin.x, z: origin.z, cos: c, sin: s };

/** Frame (x to port, z ahead) → world (x, z). */
export function toWorld(x: number, z: number): [number, number] {
  return [origin.x + x * c + z * s, origin.z - x * s + z * c];
}
/** World (x, z) → frame. */
export function toFrame(x: number, z: number): [number, number] {
  const dx = x - origin.x;
  const dz = z - origin.z;
  return [dx * c - dz * s, dx * s + dz * c];
}

/** Island-local (x, z) → world. */
export const islandToWorld = (x: number, z: number) => toWorld(island.at[0] + x, island.at[1] + z);
/** World (x, z) → island-local. */
export function worldToIsland(x: number, z: number): [number, number] {
  const [fx, fz] = toFrame(x, z);
  return [fx - island.at[0], fz - island.at[1]];
}
/** Island-local (x, y, z) → a world point. */
export function islandPoint(x: number, y: number, z: number) {
  const [wx, wz] = islandToWorld(x, z);
  return new Vector3(wx, y, wz);
}

/** The island's centre in the world, and the heading of its axes. */
export const ISLAND = { world: islandToWorld(0, 0), yaw: FRAME_YAW };

/**
 * Her one voyage: from where she lies (world x, z, heading; in open water, never in the harbour), on ahead the way she
 * points, out in the open water off the harbour mouth, in through it and alongside the main pier, bow towards the
 * island, slowing to her berth.
 */
export function courseToHarbour(from: { x: number; z: number; yaw: number }) {
  const [sx, sz] = worldToIsland(from.x, from.z);
  const fx = Math.sin(from.yaw - FRAME_YAW);
  const fz = Math.cos(from.yaw - FRAME_YAW);
  const [bx, bz] = island.harbour.berth;
  const [mx, mz] = island.harbour.mouth;
  // She arrives once and never leaves (owner Task 2): a second request once she lies at the berth is the camera alone
  // (sequences/voyage.ts), so every course starts in open water outside the harbour.
  const pts: [number, number][] = [
    [sx, sz],
    [sx + fx * 45, sz + fz * 45],
  ];
  pts.push([mx + (bx - mx) * 0.5, mz - 150], [mx + (bx - mx) * 0.7, mz], [bx, bz - 40], [bx, bz]);
  return createPath(pts.map(([x, z]) => islandToWorld(x, z)));
}

/** The arrival shots (world): the approach after the sea mist (A, a slow drift) and the berth (B). */
export function arrivalShots() {
  const [bx, bz] = island.harbour.berth;
  return {
    // Low off her port bow, looking up the harbour at the whole island rising behind it.
    a: { position: islandPoint(-150, 28, -640), target: islandPoint(10, 55, -260) },
    // Higher over the breakwater, the camera turning to frame her alongside the pier with the plaza and districts.
    b: { position: islandPoint(bx - 120, 70, bz - 160), target: islandPoint(bx, 12, bz + 60) },
  };
}

/** The vertical FOV CameraRig draws with on this screen (portrait screens widen it to keep the landscape width). */
export function screenFovOf(fov: number, aspect: number) {
  const tan = Math.tan((fov * Math.PI) / 360) * Math.max(1, 1.3 / aspect);
  return Math.min(Math.min(100, fov + 25), (360 / Math.PI) * Math.atan(tan));
}

/** The island overview's field of view (degrees, before CameraRig widens it on portrait screens). */
export const AERIAL_FOV = 50;

/** A place the orbit camera turns round: its centre (world), its size, and the default view (az round, el up, dist). */
export type Focus = {
  centre: Vector3;
  radius: number;
  view: { az: number; el: number; dist: number };
  /** A second composition the visitor can switch to (the island's top view). */
  alt?: { label: string; view: { az: number; el: number; dist: number } };
  limits: { minDist: number; maxDist: number; minEl: number; maxEl: number };
};

/** The azimuth (world) of a camera standing on the harbour side of `centre`: looking from the sea, as she arrived. */
function fromHarbour(centre: Vector3) {
  const p = islandPoint(island.harbour.plaza[0], 0, island.harbour.plaza[1] - 120);
  return Math.atan2(p.x - centre.x, p.z - centre.z);
}

/**
 * The whole island (owner, 2026-11-01: a more oblique three-quarter view, so the terrain's depth and the architecture
 * read; the earlier, steeper view from over the harbour stays one click away as the top view). Each is found by a short
 * search for the nearest distance at which the coast all round is on screen (`aspect`: width / height; narrow screens
 * step further back).
 */
export function islandFocus(aspect = 16 / 9): Focus {
  const r = island.radius;
  const centre = islandPoint(0, 30, -40);
  const harbourSide = fromHarbour(centre);
  const cam = new PerspectiveCamera(screenFovOf(AERIAL_FOV, aspect), aspect, 1, 20000);
  const ring = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return islandPoint(Math.cos(a) * r * 0.95, 0, Math.sin(a) * r * 0.95);
  });
  const fit = (az: number, el: number) => {
    let dist = r;
    for (; dist < r * 8; dist *= 1.04) {
      const h = Math.cos(el) * dist;
      cam.position.set(
        centre.x + Math.sin(az) * h,
        centre.y + Math.sin(el) * dist,
        centre.z + Math.cos(az) * h,
      );
      cam.lookAt(centre);
      cam.updateMatrixWorld();
      if (
        ring.every((p) => {
          const q = p.clone().project(cam);
          return Math.abs(q.x) < 0.95 && Math.abs(q.y) < 0.85;
        })
      )
        break;
    }
    return { az, el, dist };
  };
  const view = fit(harbourSide + 0.5, 0.4);
  const top = fit(harbourSide, 0.62);
  return {
    centre,
    radius: r,
    view,
    alt: { label: "Top view", view: top },
    limits: { minDist: r * 0.55, maxDist: Math.max(view.dist, top.dist) * 1.6, minEl: 0.18, maxEl: 1.35 },
  };
}

/** A district: orbiting its middle, from its harbour side, close enough to read its architecture. */
export function districtFocus(d: District, heightAt: (x: number, z: number) => number): Focus {
  const [x, z] = d.at;
  const centre = islandPoint(x, Math.max(4, heightAt(x, z)) + 10, z);
  return {
    centre,
    radius: d.radius,
    view: { az: fromHarbour(centre), el: 0.55, dist: d.radius * 2.1 },
    limits: { minDist: d.radius * 0.7, maxDist: d.radius * 3.4, minEl: 0.15, maxEl: 1.3 },
  };
}

/** The harbour: her berth and the waterfront at the middle, from out over the basin to the south-west. */
export function harbourFocus(): Focus {
  const [bx, bz] = island.harbour.berth;
  const centre = islandPoint(bx * 0.5, 6, bz + 25);
  return {
    centre,
    radius: 120,
    view: { az: fromHarbour(centre) + 0.55, el: 0.42, dist: 200 },
    limits: { minDist: 45, maxDist: 460, minEl: 0.1, maxEl: 1.3 },
  };
}

/** A checkpoint: its landmark at the middle, seen from the district's centre side (the way a visitor walks up). */
export function checkpointFocus(
  d: District,
  cp: Checkpoint,
  heightAt: (x: number, z: number) => number,
): Focus {
  const [x, z] = districtToIsland(d, cp.at[0], cp.at[1]);
  const centre = islandPoint(x, heightAt(x, z) + cp.lift, z);
  const from = islandPoint(d.at[0], 0, d.at[1]);
  // From the district's middle towards the landmark, then round 35°: three-quarter, not head-on.
  const az = Math.atan2(from.x - centre.x, from.z - centre.z) + 0.6;
  return {
    centre,
    radius: cp.distance,
    view: { az, el: 0.42, dist: cp.distance },
    limits: { minDist: cp.distance * 0.5, maxDist: cp.distance * 2.5, minEl: 0.12, maxEl: 1.3 },
  };
}

/** A focus's camera place for a view. */
export function viewPosition(f: Focus, view = f.view) {
  const h = Math.cos(view.el) * view.dist;
  return new Vector3(
    f.centre.x + Math.sin(view.az) * h,
    f.centre.y + Math.sin(view.el) * view.dist,
    f.centre.z + Math.cos(view.az) * h,
  );
}

/** Each district's centre in the world (labels on the overview). */
export const DISTRICTS = island.districts.map((d) => ({ district: d, world: islandToWorld(...d.at) }));
export { ROUTE_LENGTH };
