import gsap from "gsap";
import { CatmullRomCurve3, Vector3, type Object3D } from "three";
import { audio } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";

// Shot framing for the greybox ship (stern at +z, mast at z = -0.5). Retuned when the real ship lands.
export const HELM_CAMERA = { position: new Vector3(4.5, 3.4, 9), target: new Vector3(0, 1.6, 3) };
const MAST_CAMERA = { position: new Vector3(3.2, 4.6, 1.2), target: new Vector3(0, 5, -0.5) };
const cameraPath = new CatmullRomCurve3([
  HELM_CAMERA.position,
  new Vector3(5.2, 4.2, 5),
  MAST_CAMERA.position,
]);

export function resetToArrival(wheel: Object3D) {
  rig.position.copy(HELM_CAMERA.position);
  rig.target.copy(HELM_CAMERA.target);
  wheel.rotation.z = 0;
}

/** One continuous shot: wheel turns, camera glides helm → mast. The ship never moves. Skip = tl.progress(1). */
export function helmToMast(wheel: Object3D) {
  const shot = { p: 0 };
  return gsap
    .timeline()
    .call(() => audio.play("wheelCreak"), [], 0)
    .to(wheel.rotation, { z: -Math.PI * 0.75, duration: 1.6, ease: "back.out(1.4)" }, 0)
    .to(
      shot,
      {
        p: 1,
        duration: 3.2,
        ease: "power2.inOut",
        onUpdate: () => {
          cameraPath.getPoint(shot.p, rig.position);
          rig.target.lerpVectors(HELM_CAMERA.target, MAST_CAMERA.target, shot.p);
        },
      },
      0.5,
    );
}
