import gsap from "gsap";
import { CubicBezierCurve3, MathUtils, Vector3, type Object3D } from "three";
import type { Cue } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";
import { orbitAround } from "@/scene/controls";

// Framings in world coordinates of the ship at rest (bow +z; the helm hub stands at rest-world ≈ (0, 4.79, -8.6)).
export const ARRIVAL_CAMERA = { position: new Vector3(22, 12, -48), target: new Vector3(0, 11, -6), fov: 45 };
/**
 * First person at the helm: eye 1.65 m above the quarterdeck, 2.2 m behind the hub on the centreline (as far back as the
 * mizzen mast, 0.5 m behind the eye, allows), pitched 12° down with a 55° FOV so the whole wheel and its brass hub are
 * in frame without wide-angle stretching at the edges.
 */
export const HELM_CAMERA = {
  position: new Vector3(0, 5.41, -10.8),
  target: new Vector3(0, 5.41 - 10 * Math.tan((12 * Math.PI) / 180), -0.8),
  fov: 55,
};
/** Phase 2's scroll reveal ends here (helm → mast); nothing glides to it yet. */
export const MAST_CAMERA = { position: new Vector3(9, 11, -11), target: new Vector3(0, 16, -2.5) };

/**
 * One sweeping arc (a single cubic Bézier, sampled by arc length so equal time covers equal distance): in from the stern
 * quarter wide of the poop-deck castle, in over the starboard rail ahead of the mizzen mast, settling behind the wheel.
 * Control points from a grid search: the gentlest single curve that clears every obstacle (the mizzen and its sail rule
 * out approaching from behind or above).
 * enteringHelm.test.ts checks it never enters the castle, the mast or the deck.
 */
export const approach = new CubicBezierCurve3(
  ARRIVAL_CAMERA.position,
  new Vector3(19, 13, -20),
  new Vector3(9, 9, -11),
  HELM_CAMERA.position,
);

export function resetToArrival(wheel: Object3D) {
  rig.position.copy(ARRIVAL_CAMERA.position);
  rig.target.copy(ARRIVAL_CAMERA.target);
  rig.fov = ARRIVAL_CAMERA.fov;
  rig.anchor = 0;
  rig.orbit.az = rig.orbit.el = 0;
  wheel.rotation.z = 0;
}

/** Fraction of the approach curve over which the visitor's orbit swing unwinds back onto it. */
export const ORBIT_UNWIND = 0.7;
const SAMPLES = 256;

/**
 * The glide's path from an orbited start: the approach curve, swung about the ship by the part of the orbit not yet
 * unwound. Sampled by arc length (`point(f)`: f = fraction of the distance travelled), so the whole flight, swing and
 * approach together, moves at one even speed.
 */
export function glidePath(from: { az: number; el: number }) {
  const at = (u: number, out: Vector3) => {
    const swing = 1 - MathUtils.smootherstep(u, 0, ORBIT_UNWIND);
    return orbitAround(approach.getPointAt(u, out), from.az * swing, from.el * swing, out);
  };
  const lengths = [0];
  const a = at(0, new Vector3());
  const b = new Vector3();
  for (let i = 1; i <= SAMPLES; i++) {
    at(i / SAMPLES, b);
    lengths.push(lengths[i - 1] + a.distanceTo(b));
    a.copy(b);
  }
  const length = lengths[SAMPLES];
  return {
    length,
    point(f: number, out: Vector3) {
      const d = MathUtils.clamp(f, 0, 1) * length;
      let i = 1;
      while (i < SAMPLES && lengths[i] < d) i++;
      const u = (i - 1 + (d - lengths[i - 1]) / Math.max(1e-9, lengths[i] - lengths[i - 1])) / SAMPLES;
      return at(u, out);
    },
  };
}

/**
 * One continuous glide from the arrival framing (as orbited by the visitor, `from`) to the helm; the wheel nudges as
 * it lands. The ship never moves. The first frame is exactly the orbited pose; one ease drives everything.
 */
export function enteringHelm(wheel: Object3D, play: (cue: Cue) => void, from = { az: 0, el: 0 }) {
  const shot = { p: 0 };
  const path = glidePath(from);
  const place = () => {
    path.point(shot.p, rig.position);
    rig.target.lerpVectors(ARRIVAL_CAMERA.target, HELM_CAMERA.target, shot.p);
    rig.fov = MathUtils.lerp(ARRIVAL_CAMERA.fov, HELM_CAMERA.fov, shot.p);
    rig.anchor = shot.p; // world-fixed at the start, carried by the ship on arrival
  };
  // Longer paths (from round the ship) get more time, but less than in proportion: 4 s from the arrival framing,
  // 6.7 s from the bow.
  const duration = 4 * Math.sqrt(path.length / approach.getLength());
  const landing = duration - 0.6;
  rig.orbit.az = rig.orbit.el = 0; // the orbit now lives in the path
  place(); // this frame already, before GSAP's first tick: no one-frame jump
  return gsap
    .timeline()
    .to(
      shot,
      {
        p: 1,
        duration,
        ease: "sine.inOut",
        // Position, aim, FOV and the hand-over to the ship all follow the same eased progress: one motion, no stages.
        onUpdate: place,
      },
      0,
    )
    .call(() => play("wheelCreak"), [], landing)
    .to(wheel.rotation, { z: -0.5, duration: 0.9, ease: "back.out(1.6)" }, landing);
}
