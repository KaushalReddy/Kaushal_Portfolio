import gsap from "gsap";
import { CubicBezierCurve3, MathUtils, Vector3, type Object3D } from "three";
import type { Cue } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";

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
  wheel.rotation.z = 0;
}

/** One continuous glide from the arrival framing to the helm; the wheel nudges as it lands. The ship never moves. */
export function enteringHelm(wheel: Object3D, play: (cue: Cue) => void) {
  const shot = { p: 0 };
  return gsap
    .timeline()
    .to(
      shot,
      {
        p: 1,
        duration: 4,
        ease: "sine.inOut",
        // Position, aim, FOV and the hand-over to the ship all follow the same eased progress: one motion, no stages.
        onUpdate: () => {
          approach.getPointAt(shot.p, rig.position);
          rig.target.lerpVectors(ARRIVAL_CAMERA.target, HELM_CAMERA.target, shot.p);
          rig.fov = MathUtils.lerp(ARRIVAL_CAMERA.fov, HELM_CAMERA.fov, shot.p);
          rig.anchor = shot.p; // world-fixed at the start, carried by the ship on arrival
        },
      },
      0,
    )
    .call(() => play("wheelCreak"), [], 3.4)
    .to(wheel.rotation, { z: -0.5, duration: 0.9, ease: "back.out(1.6)" }, 3.4);
}
