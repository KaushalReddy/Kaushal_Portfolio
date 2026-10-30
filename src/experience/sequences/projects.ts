import gsap from "gsap";
import { Vector3 } from "three";
import { holdView, rig } from "@/scene/CameraRig";
import { dissolve } from "@/scene/ship/dissolve";
import { ROUTE_LENGTH, hermite, routePose, voyage } from "../route";
import { veiledCut } from "./setSail";

// On to the projects (owner, 2026-10-29/30): from wherever she lies, the camera leaves the ship (fixed in the world
// from here) and at once rolls back as she gathers way and sails off ahead, stern to it, keeping her in view; then,
// in the same unbroken curve, it sweeps up into an aerial view over the open sea as she comes smoothly to rest. This is the only sequence on the way to the projects that
// moves her; it ends in the stationary selector (machine.ts projectSelect), where nothing moves her until a project
// is confirmed. One director run: cancelling it (menu, restart) leaves her wherever it stopped, never sailing on.

export const AERIAL = {
  /** Metres she sails ahead before coming to rest, and how long it takes (s). */
  recede: 70,
  sailSeconds: 6,
  /** Seconds of the camera's whole move (rolling back, then up into the sky view), from the click. */
  cameraSeconds: 7.5,
  /** How far the camera rolls back first (m, along her line) and how high it is then (m above where it started). */
  rollBack: 55,
  rollLift: 8,
  /** The aerial pose: metres above the sea, behind where she started, and the aim's distance beyond where she stops. */
  height: 110,
  back: 40,
  ahead: 60,
  fov: 50,
};
/** Metres the camera's path may come within the rigging as she sails out from under a close view. */
const DISSOLVE = 1.2;

/** Where she ends up and the aerial pose over her, from where she lies now (pure; exported for tests). */
export function aerialPlan() {
  const start = routePose(voyage.u);
  const fwd = new Vector3(Math.sin(start.yaw), 0, Math.cos(start.yaw));
  const stopU = voyage.u + AERIAL.recede / ROUTE_LENGTH;
  const stop = routePose(stopU);
  return {
    stopU,
    fwd,
    /** Where she comes to rest (the camera watches her there on the way). */
    stop: new Vector3(stop.x, 6, stop.z),
    position: new Vector3(start.x, AERIAL.height, start.z).addScaledVector(fwd, -AERIAL.back),
    target: new Vector3(stop.x, 0, stop.z).addScaledVector(fwd, AERIAL.ahead),
  };
}

/** A point on the quadratic Bézier a → c → b at t. */
const bezier = (a: Vector3, c: Vector3, b: Vector3, t: number, out: Vector3) =>
  out
    .copy(a)
    .multiplyScalar((1 - t) * (1 - t))
    .addScaledVector(c, 2 * t * (1 - t))
    .addScaledVector(b, t * t);

export function projectsReveal() {
  const plan = aerialPlan();
  holdView(); // the camera leaves the ship exactly where it is, now fixed in the world
  // One curve from the current view: first back along her line (rolling back as she sails away), then up and over
  // into the sky view; the aim follows her out to where she stops, then on to the open sea beyond.
  const from = rig.position.clone();
  const aimFrom = rig.target.clone();
  const back = from
    .clone()
    .addScaledVector(plan.fwd, -AERIAL.rollBack)
    .setY(from.y + AERIAL.rollLift);
  // A setter, not onUpdate: a skip must land on the end of the curve (director.skipSequence).
  let t = 0;
  const move = {
    get t() {
      return t;
    },
    set t(v: number) {
      t = v;
      bezier(from, back, plan.position, v, rig.position);
      bezier(aimFrom, plan.stop, plan.target, v, rig.target);
    },
  };
  return (
    gsap
      .timeline()
      // She gathers way from rest, sails off ahead and settles to rest (ease in and out: smooth at both ends).
      .to(voyage, { u: plan.stopU, duration: AERIAL.sailSeconds, ease: hermite(0, 0) }, 0)
      // A close view (the mast, the film's nearest shots) would otherwise have rigging pass through the camera.
      .fromTo(dissolve, { value: DISSOLVE }, { value: 0, duration: 2.5, ease: "power1.in" }, 0)
      // The camera moves from the click (no hold): rolling back, then up into the sky.
      // Leaving at once at a gentle pace (start slope 0.8: moving from the click, no jolt), settling to rest.
      .to(move, { t: 1, duration: AERIAL.cameraSeconds, ease: hermite(0.8, 0) }, 0)
      .to(rig, { fov: AERIAL.fov, duration: AERIAL.cameraSeconds, ease: "sine.inOut" }, 0)
  );
}

/** Reduced motion: a short veiled cut to her at rest further on, seen from the aerial view. */
export function projectsRevealCut() {
  const plan = aerialPlan();
  return veiledCut(() => {
    holdView();
    voyage.u = plan.stopU;
    rig.position.copy(plan.position);
    rig.target.copy(plan.target);
    rig.fov = AERIAL.fov;
    dissolve.value = 0;
  });
}
