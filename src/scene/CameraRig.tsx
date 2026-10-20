"use client";

import { useFrame } from "@react-three/fiber";
import { MathUtils, Vector3, type PerspectiveCamera } from "three";

const BASE_FOV = 45;
const MAX_FOV = 70;

// Sole owner of the camera. GSAP sequences tween `rig`; this applies it once per frame.
export const rig = {
  position: new Vector3(),
  target: new Vector3(),
};

export function CameraRig() {
  useFrame(({ camera, size }) => {
    camera.position.copy(rig.position);
    camera.lookAt(rig.target);
    // Portrait screens: widen the vertical FOV so the ship keeps roughly its desktop width in frame.
    const cam = camera as PerspectiveCamera;
    const tan = Math.tan(MathUtils.degToRad(BASE_FOV / 2)) * Math.max(1, 1.3 / (size.width / size.height));
    const fov = Math.min(MAX_FOV, MathUtils.radToDeg(2 * Math.atan(tan)));
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}
