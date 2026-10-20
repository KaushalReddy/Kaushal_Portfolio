import gsap from "gsap";
import { CatmullRomCurve3, MathUtils, Vector3, type Object3D } from "three";
import type { Cue } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";

// Framings in world coordinates of the ship at rest (bow +z; the helm hub stands at rest-world ≈ (0, 4.67, -9.4)).
export const ARRIVAL_CAMERA = { position: new Vector3(22, 12, -48), target: new Vector3(0, 11, -6), fov: 45 };
/**
 * First person at the helm: eye 1.65 m above the quarterdeck, 1.3 m behind the hub on the centreline (the double helm's
 * near wheel is then ~1.0 m away), looking towards the bow pitched 6° down; with a 67° FOV the horizon sits ≈ 42% from
 * the top and the near rim top ≈ 55%.
 */
export const HELM_CAMERA = {
  position: new Vector3(0, 5.41, -10.7),
  target: new Vector3(0, 5.41 - 10 * Math.tan((6 * Math.PI) / 180), -0.7),
  fov: 67,
};
/** Phase 2's scroll reveal ends here (helm → mast); nothing glides to it yet. */
export const MAST_CAMERA = { position: new Vector3(9, 11, -11), target: new Vector3(0, 16, -2.5) };

// Arcs in from the stern quarter outside the poop-deck castle (|x| < 4.1 up to y 7.6 aft of z -13), crosses the rail
// onto the quarterdeck ahead of the mizzen mast (centreline, z ≈ -11.3), and settles behind the wheel.
const approach = new CatmullRomCurve3([
  ARRIVAL_CAMERA.position,
  new Vector3(12, 10.5, -30),
  new Vector3(5.5, 8.4, -14),
  new Vector3(2.6, 6.4, -11.2),
  HELM_CAMERA.position,
]);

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
        duration: 3.6,
        ease: "power2.inOut",
        onUpdate: () => {
          approach.getPoint(shot.p, rig.position);
          rig.target.lerpVectors(ARRIVAL_CAMERA.target, HELM_CAMERA.target, shot.p);
          rig.fov = MathUtils.lerp(ARRIVAL_CAMERA.fov, HELM_CAMERA.fov, shot.p);
          // Hand over from world-fixed to ship-carried as the camera comes aboard (last half of the glide).
          rig.anchor = MathUtils.smoothstep(shot.p, 0.45, 0.9);
        },
      },
      0,
    )
    .call(() => play("wheelCreak"), [], 2.9)
    .to(wheel.rotation, { z: -0.5, duration: 0.9, ease: "back.out(1.6)" }, 2.9);
}
