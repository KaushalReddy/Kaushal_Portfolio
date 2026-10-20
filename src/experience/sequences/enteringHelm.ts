import gsap from "gsap";
import { CatmullRomCurve3, Vector3, type Object3D } from "three";
import type { Cue } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";

// World-space framings for the Pinnace (metres; bow +z, wheel stand-in at world ≈ (0, 4.6, -9.6) after the 1.8 m draft).
export const ARRIVAL_CAMERA = { position: new Vector3(22, 12, -48), target: new Vector3(0, 11, -6) };
/** Behind and slightly above the wheel (aft of the mizzen), looking forward along the deck with the sails above. */
export const HELM_CAMERA = { position: new Vector3(2.4, 7.9, -14.6), target: new Vector3(-0.4, 3.6, 2) };
/** Phase 2's scroll reveal ends here (helm → mast); nothing glides to it yet. */
export const MAST_CAMERA = { position: new Vector3(9, 11, -11), target: new Vector3(0, 16, -2.5) };

// Arcs in over the stern from behind-right and settles at the helm, staying aft of the mizzen sail (z ≈ -12) throughout.
const approach = new CatmullRomCurve3([
  ARRIVAL_CAMERA.position,
  new Vector3(12, 11, -34),
  new Vector3(5.5, 9, -21),
  HELM_CAMERA.position,
]);

export function resetToArrival(wheel: Object3D) {
  rig.position.copy(ARRIVAL_CAMERA.position);
  rig.target.copy(ARRIVAL_CAMERA.target);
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
        },
      },
      0,
    )
    .call(() => play("wheelCreak"), [], 2.9)
    .to(wheel.rotation, { z: -0.5, duration: 0.9, ease: "back.out(1.6)" }, 2.9);
}
