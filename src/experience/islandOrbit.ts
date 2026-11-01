import { MathUtils, Vector3 } from "three";
import type { Focus } from "./archipelago";

// Exploring the project island (docs/PLAN.md Phase 6; owner, 2026-10-30: "genuinely interactive 360-degree
// exploration"): a free orbit round a focus (the whole island, a district or a checkpoint; experience/archipelago.ts),
// driven by the visitor's drag, wheel, pinch and keys (ui/IslandGuide), damped, within the focus's limits, the camera
// never inside the ground or the canopy under it. Pure: scene/ports/IslandOrbit applies it each frame through the
// camera rig. Nothing here moves the ship.

/**
 * Pending input from the visitor, consumed each frame: azimuth and elevation steps (rad), a zoom factor, a reset to the
 * focus's default view, or another view to ease to (the focus's alternative).
 */
export const orbitInput = {
  az: 0,
  el: 0,
  zoom: 1,
  reset: false,
  view: null as { az: number; el: number; dist: number } | null,
};

/** The orbit's state: its focus, current and target view. */
export const islandOrbit = {
  active: false,
  focus: null as Focus | null,
  az: 0,
  el: 0,
  dist: 0,
  target: { az: 0, el: 0, dist: 0 },
};

/** Starts orbiting `focus` from its default view (where the glide into it ended). */
export function beginOrbit(focus: Focus) {
  Object.assign(islandOrbit, { active: true, focus, ...focus.view });
  Object.assign(islandOrbit.target, focus.view); // the same object: a tween on it (a checkpoint's drift) keeps working
  Object.assign(orbitInput, { az: 0, el: 0, zoom: 1, reset: false, view: null });
}

export function endOrbit() {
  islandOrbit.active = false;
}

/**
 * One frame of the orbit: applies the visitor's input to the target (clamped to the focus's limits; the azimuth is
 * free all the way round), eases the view towards it, and writes the camera's place and aim into `out`, lifted clear
 * of the ground (`ground(x, z)`: the surface height there, canopy included).
 */
export function stepOrbit(
  dt: number,
  ground: (x: number, z: number) => number,
  out = { position: new Vector3(), target: new Vector3() },
) {
  const o = islandOrbit;
  const f = o.focus!;
  const lim = f.limits;
  if (orbitInput.reset) Object.assign(o.target, f.view);
  if (orbitInput.view) Object.assign(o.target, orbitInput.view);
  o.target.az += orbitInput.az;
  o.target.el = MathUtils.clamp(o.target.el + orbitInput.el, lim.minEl, lim.maxEl);
  o.target.dist = MathUtils.clamp(o.target.dist * orbitInput.zoom, lim.minDist, lim.maxDist);
  Object.assign(orbitInput, { az: 0, el: 0, zoom: 1, reset: false, view: null });
  // Shortest way round to the target azimuth, eased; elevation and distance eased.
  const k = 1 - Math.exp(-8 * Math.min(dt, 0.1));
  o.az += Math.atan2(Math.sin(o.target.az - o.az), Math.cos(o.target.az - o.az)) * k;
  o.el += (o.target.el - o.el) * k;
  o.dist += (o.target.dist - o.dist) * k;
  const c = f.centre;
  const h = Math.cos(o.el) * o.dist;
  out.position.set(c.x + Math.sin(o.az) * h, c.y + Math.sin(o.el) * o.dist, c.z + Math.cos(o.az) * h);
  // Never inside a hill or the trees: well above the surface under the camera and a little way towards the focus.
  const ahead = (t: number) =>
    ground(out.position.x + (c.x - out.position.x) * t, out.position.z + (c.z - out.position.z) * t);
  out.position.y = Math.max(
    out.position.y,
    ground(out.position.x, out.position.z) + 18,
    ahead(0.15) + 14,
    ahead(0.3) + 8,
  );
  out.target.copy(c);
  return out;
}
