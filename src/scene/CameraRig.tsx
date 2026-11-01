"use client";

import { useFrame } from "@react-three/fiber";
import { MathUtils, Matrix4, Vector3, type PerspectiveCamera } from "three";
import { ARRIVAL_CAMERA, shotFor, type Shot } from "@/experience/sequences/cameras";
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
  /**
   * The journey's cinematic shot (index into the journey, sequences/cameras.ts shotFor; −1: none) and its progress
   * 0 … 1, both GSAP's (sequences/journey.ts). While one plays it stands in for the follow pose.
   */
  shot: -1,
  shotT: 0,
  /**
   * 0 … 1 (GSAP's): the follow view drawing back and up over a long passage (the voyage to a project), so the sea opens
   * out and the destination grows ahead while she stays in view.
   */
  pull: 0,
  /** A still pose (her heading frame) the follow layer glides to when there is no shot: the mast view on the way home. */
  hold: null as Shot | null,
  /**
   * 0 … 1 glide (GSAP's) from the pose captured by captureGlide() to the current shot or, with no shot, the follow
   * pose: round the ship (polar, in her heading frame), never through her.
   */
  glide: 1,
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
let followYaw: number | null = null;
const followPos = new Vector3();
const followAim = new Vector3();
/** Where the camera tracks along the ship's way (world x, z), easing after her. */
const tracked = { x: 0, z: 0 };
/** The pose a glide starts from, in the ship's heading frame (x = port, z = bow; captureGlide). */
const glideFrom = { pos: new Vector3(), aim: new Vector3() };
/** Lift and outward swing (m) at the middle of a glide, keeping it clear of the rigging. */
const GLIDE_LIFT = 4;
const GLIDE_SWING = 12;
/** The camera's last pose (world), for captureGlide. */
const last = { pos: new Vector3(), aim: new Vector3() };
const local = { pos: new Vector3(), aim: new Vector3() };
const lag = new Vector3();
/**
 * In a journey shot the camera follows only this share of her travel since the shot began, so she sails forward
 * through the frame (owner, 2026-10-30: she didn't look as if she was sailing); the aim stays on her.
 */
const SHOT_KEEP = 0.8;
const shotOrigin = { x: 0, z: 0, shot: -1 };

/** Interpolates two heading-frame points round the ship (angle and radius about her middle), height linearly. */
function polarLerp(a: Vector3, b: Vector3, t: number, out: Vector3, swing = 0) {
  const ra = Math.hypot(a.x, a.z);
  const from = Math.atan2(a.x, a.z);
  const turn = Math.atan2(Math.sin(Math.atan2(b.x, b.z) - from), Math.cos(Math.atan2(b.x, b.z) - from));
  const angle = from + turn * t;
  const r = ra + (Math.hypot(b.x, b.z) - ra) * t + swing * Math.sin(Math.PI * t);
  return out.set(Math.sin(angle) * r, a.y + (b.y - a.y) * t, Math.cos(angle) * r);
}

/** World → the ship's heading frame (about where she lies, turned by the follow heading). */
function toLocal(world: Vector3, out: Vector3) {
  const yaw = followYaw ?? shipPlace.yaw;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const dx = world.x - shipPlace.x;
  const dz = world.z - shipPlace.z;
  return out.set(dx * c - dz * s, world.y, dx * s + dz * c);
}

/**
 * Hands the camera to the world-fixed base layer exactly where it is now (no jump): base pose = the current view,
 * not carried by the ship, no orbit, follow, shot or look offsets. Sequences then move rig.position / rig.target.
 */
export function holdView() {
  rig.position.copy(last.pos);
  rig.target.copy(last.aim);
  rig.anchor = 0;
  rig.orbit.az = rig.orbit.el = 0;
  rig.orbit.fit = 1;
  rig.look.yaw = rig.look.pitch = 0;
  rig.follow = 0;
  rig.shot = -1;
  rig.hold = null;
  rig.glide = 1;
}

/** Starts a glide from wherever the camera is now (a new shot, or back to the follow view). */
export function captureGlide() {
  toLocal(last.pos, glideFrom.pos);
  toLocal(last.aim, glideFrom.aim);
  rig.glide = 0;
}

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
  // The pose in her heading frame: the shot's move, or the follow offset carried by the eased track.
  const shot = shotFor(rig.shot) ?? rig.hold;
  if (shot) {
    // Framed on the ship herself, not the eased track, so each move holds its composition.
    tracked.x = shipPlace.x;
    tracked.z = shipPlace.z;
    polarLerp(shot.from, shot.to, rig.shotT, local.pos);
    local.aim.lerpVectors(shot.aimFrom, shot.aimTo, rig.shotT);
  } else {
    lag.set(tracked.x, 0, tracked.z).sub(followPos.set(shipPlace.x, 0, shipPlace.z));
    const lx = lag.x * c - lag.z * s;
    const lz = lag.x * s + lag.z * c;
    local.pos
      .copy(FOLLOW_CAMERA.offset)
      .multiplyScalar(1 + 1.6 * rig.pull)
      .add(followPos.set(lx, 40 * rig.pull, lz));
    local.aim.copy(FOLLOW_CAMERA.lookAhead).add(followPos.set(lx, 0, lz + 220 * rig.pull));
  }
  if (rig.glide < 1) {
    const g = rig.glide;
    polarLerp(glideFrom.pos, local.pos, g, local.pos, GLIDE_SWING).y += GLIDE_LIFT * Math.sin(Math.PI * g);
    local.aim.lerpVectors(glideFrom.aim, local.aim, g);
  }
  const place = (v: Vector3, out: Vector3) =>
    out.set(shipPlace.x + v.x * c + v.z * s, v.y, shipPlace.z - v.x * s + v.z * c);
  place(local.pos, followPos);
  place(local.aim, followAim);
  if (rig.shot >= 0) {
    if (shotOrigin.shot !== rig.shot || shipPlace.cut) {
      shotOrigin.shot = rig.shot;
      shotOrigin.x = shipPlace.x;
      shotOrigin.z = shipPlace.z;
    }
    followPos.x -= (1 - SHOT_KEEP) * (shipPlace.x - shotOrigin.x);
    followPos.z -= (1 - SHOT_KEEP) * (shipPlace.z - shotOrigin.z);
  } else shotOrigin.shot = -1;
}

/** Back to the arrival: the follow view off and its heading forgotten. */
export function resetFollow() {
  rig.follow = 0;
  rig.pull = 0;
  rig.shot = -1;
  rig.hold = null;
  rig.glide = 1;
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
    // The voyage: blend to the follow layer (glides round the ship are its own; this blend only hands over).
    if (rig.follow > 0) {
      followPose(Math.min(dt, 0.1));
      camera.position.lerp(followPos, rig.follow);
      target.lerp(followAim, rig.follow);
    } else followYaw = null;
    if (rig.look.yaw || rig.look.pitch) {
      gaze.subVectors(target, camera.position);
      right.crossVectors(gaze, UP).normalize();
      gaze.applyAxisAngle(right, rig.look.pitch).applyAxisAngle(UP, -rig.look.yaw);
      target.addVectors(camera.position, gaze);
    }
    last.pos.copy(camera.position);
    last.aim.copy(target);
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
