"use client";

import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";

// Sole owner of the camera. GSAP sequences tween `rig`; this applies it once per frame.
export const rig = {
  position: new Vector3(),
  target: new Vector3(),
};

export function CameraRig() {
  useFrame(({ camera }) => {
    camera.position.copy(rig.position);
    camera.lookAt(rig.target);
  });
  return null;
}
