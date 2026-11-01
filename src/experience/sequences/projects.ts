import { Vector3 } from "three";
import { rig } from "@/scene/CameraRig";

// Shared camera moves for the projects (docs/PLAN.md Phase 6): one quadratic Bézier from the current view to a new one.

/** A point on the quadratic Bézier a → c → b at t. */
const bezier = (a: Vector3, c: Vector3, b: Vector3, t: number, out: Vector3) =>
  out
    .copy(a)
    .multiplyScalar((1 - t) * (1 - t))
    .addScaledVector(c, 2 * t * (1 - t))
    .addScaledVector(b, t * t);

/**
 * A camera move along one curve from the current view (rig.position / rig.target, so call holdView first), through
 * `via` (aiming through `aimVia`), to `to` / `aimTo`. Driven through a setter, not onUpdate, so a skip lands on its
 * end. Shared by the arrival and the island's camera moves.
 */
export function cameraCurve(via: Vector3, aimVia: Vector3, to: Vector3, aimTo: Vector3) {
  const from = rig.position.clone();
  const aimFrom = rig.target.clone();
  let t = 0;
  return {
    get t() {
      return t;
    },
    set t(v: number) {
      t = v;
      bezier(from, via, to, v, rig.position);
      bezier(aimFrom, aimVia, aimTo, v, rig.target);
    },
  };
}
