"use client";

import { useFrame } from "@react-three/fiber";
import { MathUtils, Matrix4, Vector3, type PerspectiveCamera } from "three";
import { orbitAround } from "./controls";
import { DRAFT } from "./ship/buoyancy";
import { shipPose } from "./ship/Ship";

// Sole owner of the camera. It sums one-writer layers: the base pose (GSAP sequences), the orbit offset (orbit
// controller, arrival only) and the look offset (look controller, at the helm only); see controls.ts.
export const rig = {
  /** Camera position and target, in world coordinates of the ship at rest (no heave, pitch or roll). */
  position: new Vector3(),
  target: new Vector3(),
  /** Vertical FOV (degrees) on landscape screens; portrait widens it. */
  fov: 45,
  /** 0 = world-fixed camera (arrival), 1 = carried by the ship's damped heave and pitch (on deck). */
  anchor: 0,
  /** Orbit offset (radians) swinging the base position around the ship; arrival only. */
  orbit: { az: 0, el: 0 },
  /** Gaze offset (radians; yaw + = right, pitch + = up) turning the view about the eye; at the helm only. */
  look: { yaw: 0, pitch: 0 },
};

const restInverse = new Matrix4().makeTranslation(0, DRAFT, 0);
const carry = new Matrix4();
const onShip = new Vector3();
const target = new Vector3();
const base = new Vector3();
const aimAt = new Vector3();
const gaze = new Vector3();
const right = new Vector3();
const UP = new Vector3(0, 1, 0);

export function CameraRig() {
  useFrame(({ camera, size }) => {
    // On deck the camera rides with the hull, so the wheel holds its place in frame while the ship bobs.
    carry.multiplyMatrices(shipPose, restInverse);
    orbitAround(rig.position, rig.orbit.az, rig.orbit.el, base);
    // The aim point swings round with the camera (azimuth only), so the ship stays framed as at arrival.
    orbitAround(rig.target, rig.orbit.az, 0, aimAt);
    camera.position.lerpVectors(base, onShip.copy(base).applyMatrix4(carry), rig.anchor);
    target.lerpVectors(aimAt, onShip.copy(aimAt).applyMatrix4(carry), rig.anchor);
    if (rig.look.yaw || rig.look.pitch) {
      gaze.subVectors(target, camera.position);
      right.crossVectors(gaze, UP).normalize();
      gaze.applyAxisAngle(right, rig.look.pitch).applyAxisAngle(UP, -rig.look.yaw);
      target.addVectors(camera.position, gaze);
    }
    camera.lookAt(target); // world up: the horizon stays level, no roll
    // Portrait screens: widen the vertical FOV so the composition keeps roughly its landscape width.
    const cam = camera as PerspectiveCamera;
    const tan = Math.tan(MathUtils.degToRad(rig.fov / 2)) * Math.max(1, 1.3 / (size.width / size.height));
    const fov = Math.min(Math.min(100, rig.fov + 25), MathUtils.radToDeg(2 * Math.atan(tan)));
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}
