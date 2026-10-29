"use client";

import { useFrame } from "@react-three/fiber";
import { MathUtils, Matrix4, Vector3, type PerspectiveCamera } from "three";
import { voyage } from "@/experience/route";
import { ARRIVAL_CAMERA } from "@/experience/sequences/cameras";
import { bleed, visible } from "./bleed";
import { fromPivot, orbit, orbitAim, orbitAround } from "./controls";
import { DRAFT } from "./ship/buoyancy";
import { shipPlace, shipPose } from "./ship/Ship";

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
  orbit: { az: 0, el: 0, fit: 1 },
  /** Gaze offset (radians; yaw + = right, pitch + = up) turning the view about the eye; at the helm only. */
  look: { yaw: 0, pitch: 0 },
  /**
   * 0 … 1 blend from the base pose to the voyage's follow camera (GSAP: setSail, travel). The follow pose is derived
   * every frame from where the ship lies (ship/Ship.tsx shipPlace), so the camera follows without owning the ship.
   */
  follow: 0,
};

/**
 * The follow camera, in the ship's heading frame (x = port, z = bow): behind the starboard quarter and above, looking
 * ahead of the bow, so the sails read against the sea and the way ahead is in view.
 */
export const FOLLOW_CAMERA = {
  offset: new Vector3(-12, 15, -58),
  // x puts the ship's middle on the camera's centre line, so she is centred on every screen (owner, 2026-10-28: off
  // to the left on phones, where the narrow view magnifies any offset): 12 × 86 / 58 − 12.
  lookAhead: new Vector3(5.8, 7, 28),
  fov: 50,
  /** How quickly the view swings after the ship's heading in a bend (1/s): gentle, never a whip. */
  turnRate: 0.9,
  /**
   * How quickly the camera keeps up with the ship along her way (1/s): she draws ahead a little as she gathers way and
   * comes back to it as she slows, so she moves in the frame instead of being pinned to it.
   */
  keepUp: 2,
};
/** Lift (m) at the middle of the blend into or out of the follow view: the path clears the rigging. */
const FOLLOW_ARC = 6;
let followYaw: number | null = null;
const followPos = new Vector3();
const followAim = new Vector3();
/** Where the camera tracks along the ship's way (world x, z), easing after her. */
const tracked = { x: 0, z: 0 };
/** Which quarter the camera keeps to: 1 starboard, −1 port (eased). */
let followSide = 1;
const sided = new Vector3();

/** The follow camera's position and aim for the ship at shipPlace, its heading eased by `dt` (null: snap). */
function followPose(dt: number | null) {
  const yaw = shipPlace.yaw;
  if (followYaw === null || dt === null || shipPlace.cut) {
    followYaw = yaw;
    tracked.x = shipPlace.x;
    tracked.z = shipPlace.z;
  } else {
    followYaw +=
      Math.atan2(Math.sin(yaw - followYaw), Math.cos(yaw - followYaw)) *
      (1 - Math.exp(-FOLLOW_CAMERA.turnRate * dt));
    tracked.x = MathUtils.damp(tracked.x, shipPlace.x, FOLLOW_CAMERA.keepUp, dt);
    tracked.z = MathUtils.damp(tracked.z, shipPlace.z, FOLLOW_CAMERA.keepUp, dt);
  }
  const c = Math.cos(followYaw);
  const s = Math.sin(followYaw);
  const place = (v: Vector3, out: Vector3) =>
    out.set(tracked.x + v.x * c + v.z * s, v.y, tracked.z - v.x * s + v.z * c);
  // The camera keeps to the side away from the journey's markers (they float to port of the route): her starboard
  // quarter sailing out, her port quarter sailing back, swinging across as she comes about.
  const side =
    dt === null || shipPlace.cut ? voyage.facing : MathUtils.damp(followSide, voyage.facing, 0.8, dt);
  followSide = side;
  place(sided.copy(FOLLOW_CAMERA.offset).setX(FOLLOW_CAMERA.offset.x * side), followPos);
  place(sided.copy(FOLLOW_CAMERA.lookAhead).setX(FOLLOW_CAMERA.lookAhead.x * side), followAim);
}

/** Back to the arrival: the follow view off and its heading forgotten. */
export function resetFollow() {
  rig.follow = 0;
  followYaw = null;
}

/** The vertical FOV used on this screen: portrait screens widen it so the composition keeps its landscape width. */
export function screenFov(fov: number, aspect: number) {
  const tan = Math.tan(MathUtils.degToRad(fov / 2)) * Math.max(1, 1.3 / aspect);
  return Math.min(Math.min(100, fov + 25), MathUtils.radToDeg(2 * Math.atan(tan)));
}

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
  useFrame(({ camera, size }, dt) => {
    // The screen the composition is framed for (iOS draws extra rows under the browser's glass bars: bleed.ts).
    const view = visible(size);
    const aspect = view.width / view.height;
    // On deck the camera rides with the hull, so the wheel holds its place in frame while the ship bobs.
    carry.multiplyMatrices(shipPose, restInverse);
    orbitAround(rig.position, rig.orbit.az, rig.orbit.el, base);
    // Narrow screens: ease out about the pivot as the ship turns broadside, so it stays whole in frame.
    orbit.tanHalfWidth = Math.tan(MathUtils.degToRad(screenFov(ARRIVAL_CAMERA.fov, aspect)) / 2) * aspect;
    // Narrow screens: one fixed distance far enough out for the side-on view, aimed at the ship's middle (arrival only).
    if (rig.orbit.fit !== 1) fromPivot(base, rig.orbit.fit);
    // The aim point swings round with the camera (azimuth only), so the ship stays framed as at arrival.
    orbitAround(orbitAim(rig.target, rig.orbit.fit, aimAt), rig.orbit.az, 0, aimAt);
    camera.position.lerpVectors(base, onShip.copy(base).applyMatrix4(carry), rig.anchor);
    target.lerpVectors(aimAt, onShip.copy(aimAt).applyMatrix4(carry), rig.anchor);
    // The voyage: blend to the follow camera, lifting over the rigging on the way.
    if (rig.follow > 0) {
      followPose(Math.min(dt, 0.1));
      camera.position.lerp(followPos, rig.follow);
      camera.position.y += FOLLOW_ARC * Math.sin(Math.PI * rig.follow);
      target.lerp(followAim, rig.follow);
    } else followYaw = null;
    if (rig.look.yaw || rig.look.pitch) {
      gaze.subVectors(target, camera.position);
      right.crossVectors(gaze, UP).normalize();
      gaze.applyAxisAngle(right, rig.look.pitch).applyAxisAngle(UP, -rig.look.yaw);
      target.addVectors(camera.position, gaze);
    }
    camera.lookAt(target); // world up: the horizon stays level, no roll
    const cam = camera as PerspectiveCamera;
    const fov = screenFov(rig.fov, aspect);
    // R3F resets the aspect to the whole canvas on resize; the frustum is the visible screen's, extended by the bleed.
    if (cam.fov !== fov || cam.aspect !== aspect || (cam.view?.offsetY ?? 0) !== -bleed.top) {
      cam.fov = fov;
      cam.aspect = aspect;
      if (bleed.top || bleed.bottom)
        cam.setViewOffset(view.width, view.height, 0, -bleed.top, view.width, size.height);
      else cam.clearViewOffset();
      cam.updateProjectionMatrix();
    }
  });
  return null;
}
