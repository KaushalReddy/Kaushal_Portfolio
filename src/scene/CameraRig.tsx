"use client";

import { useFrame } from "@react-three/fiber";
import { MathUtils, Vector3, type PerspectiveCamera } from "three";

const BASE_FOV = 45;
const MAX_FOV = 70;
// Arrival lens shift as a fraction of the viewport: ship right of and below the hero text (landscape), below it (portrait).
const LANDSCAPE_SHIFT = [0.16, 0.1] as const;
const PORTRAIT_SHIFT = [0, 0.09] as const;

// Sole owner of the camera. GSAP sequences tween `rig`; this applies it once per frame.
export const rig = {
  position: new Vector3(),
  target: new Vector3(),
  /** 1 = arrival framing (lens shift away from the hero text), 0 = centred. */
  framing: 1,
};

export function CameraRig() {
  useFrame(({ camera, size }) => {
    camera.position.copy(rig.position);
    camera.lookAt(rig.target);
    const cam = camera as PerspectiveCamera;
    const aspect = size.width / size.height;
    // Portrait screens: widen the vertical FOV so the ship keeps roughly its desktop width in frame.
    const tan = Math.tan(MathUtils.degToRad(BASE_FOV / 2)) * Math.max(1, 1.3 / aspect);
    const fov = Math.min(MAX_FOV, MathUtils.radToDeg(2 * Math.atan(tan)));
    const [sx, sy] = aspect >= 1 ? LANDSCAPE_SHIFT : PORTRAIT_SHIFT;
    // Off-axis projection (lens shift): moves the image without moving the camera, so nothing in the scene shifts in depth.
    const ox = Math.round(-sx * rig.framing * size.width);
    const oy = Math.round(-sy * rig.framing * size.height);
    const view = cam.view;
    if (
      cam.fov !== fov ||
      !view ||
      view.offsetX !== ox ||
      view.offsetY !== oy ||
      view.fullWidth !== size.width ||
      view.fullHeight !== size.height
    ) {
      cam.fov = fov;
      cam.setViewOffset(size.width, size.height, ox, oy, size.width, size.height); // also updates the projection
    }
  });
  return null;
}
