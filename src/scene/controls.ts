import { MathUtils, Vector3 } from "three";
import { ARRIVAL_CAMERA } from "@/experience/sequences/cameras";

// The visitor's camera and wheel layers (docs/PLAN.md "Interactive helm"). Pure state + step functions, no DOM:
// Interaction.tsx feeds pointer input and steps them in useFrame; CameraRig sums the camera layers; unit-tested.

const DEG = Math.PI / 180;
/** Angle wrapped to (-π, π]. */
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Orbit pivot: the middle of the ship at the waterline (rest-world), from the model's bounds: hull and masts span
 * z -18.9…13, the bowsprit reaches 20.9. The orbit swings the camera and its aim point (ARRIVAL_CAMERA.target) about
 * it together, so the ship keeps the arrival framing's composition from every side.
 */
export const ORBIT_PIVOT = new Vector3(0, 0, -1);
/** Full 360° around the ship (owner decision 2026-10-22, was ±60°); elevation 5–40°, always above the water. */
export const ORBIT_LIMITS = { minElevation: 5 * DEG, maxElevation: 40 * DEG };
/** Elevation of the arrival framing above the pivot (≈ 14°); orbit elevation offsets are relative to it. */
const arrivalOffset = ARRIVAL_CAMERA.position.clone().sub(ORBIT_PIVOT);
export const ARRIVAL_ELEVATION = Math.atan2(arrivalOffset.y, Math.hypot(arrivalOffset.x, arrivalOffset.z));

/** The ship's half-length about the pivot (bow 21.9 m with the bowsprit, stern 17.9 m) and half-beam, metres. */
const HALF_LENGTH = 20;
const HALF_BEAM = 6;
/** Share of the screen width the ship may fill when the orbit has to pull back. */
const FILL = 0.8;
/** Distance at which the ship, seen from orbit azimuth `az`, fills FILL of a view `tanHalfWidth` wide. */
function fitDistance(az: number, tanHalfWidth: number) {
  const view = Math.atan2(arrivalOffset.x, arrivalOffset.z) + az; // 0 = end-on, ±90° = broadside
  const half = HALF_LENGTH * Math.abs(Math.sin(view)) + HALF_BEAM * Math.abs(Math.cos(view));
  return half / (FILL * tanHalfWidth);
}

/**
 * How much farther out the orbit sits so the whole ship stays in frame: on a narrow (portrait) screen the ship turns
 * broadside as you orbit and outgrows the width, so the camera eases back about the pivot. Exactly 1 at the arrival
 * view and on screens wide enough for every side (no zoom gesture; this is framing only).
 */
export function orbitFit(az: number, tanHalfWidth: number) {
  const atArrival = Math.max(arrivalOffset.length(), fitDistance(0, tanHalfWidth));
  return Math.max(1, fitDistance(az, tanHalfWidth) / atArrival);
}

/** `p` moved out along its line from the pivot by the factor `s`. */
export const fromPivot = (p: Vector3, s: number) => p.sub(ORBIT_PIVOT).multiplyScalar(s).add(ORBIT_PIVOT);

/** `p` swung around the pivot by `az` (about the vertical) and raised by `el`, keeping its distance. */
export function orbitAround(p: Vector3, az: number, el: number, out: Vector3) {
  const dx = p.x - ORBIT_PIVOT.x;
  const dy = p.y - ORBIT_PIVOT.y;
  const dz = p.z - ORBIT_PIVOT.z;
  const h = Math.hypot(dx, dz);
  const r = Math.hypot(h, dy);
  const e = Math.atan2(dy, h) + el;
  const t = Math.atan2(dx, dz) + az;
  return out.set(
    ORBIT_PIVOT.x + r * Math.cos(e) * Math.sin(t),
    ORBIT_PIVOT.y + r * Math.sin(e),
    ORBIT_PIVOT.z + r * Math.cos(e) * Math.cos(t),
  );
}

const clampEl = (e: number) =>
  MathUtils.clamp(
    e,
    ORBIT_LIMITS.minElevation - ARRIVAL_ELEVATION,
    ORBIT_LIMITS.maxElevation - ARRIVAL_ELEVATION,
  );

/** Arrival orbit: drag → target angles; the view follows damped and coasts on release (inertia). No zoom. */
export const orbit = {
  az: 0,
  el: 0,
  targetAz: 0,
  targetEl: 0,
  vAz: 0,
  vEl: 0,
  dragging: false,
  /** tan(half the horizontal FOV) at arrival on this screen, written by CameraRig; Infinity until then (fit 1). */
  tanHalfWidth: Infinity,
  /** Pointer moved by (dx, dy) px over `dt` s on a viewport `height` px tall. Drag right swings the camera left. */
  drag(dx: number, dy: number, dt: number, height: number) {
    const k = Math.PI / height; // a full-height drag = 180°
    const dAz = -dx * k;
    const dEl = dy * k * 0.5;
    this.targetAz += dAz;
    this.targetEl = clampEl(this.targetEl + dEl);
    if (dt > 0) {
      this.vAz = MathUtils.lerp(this.vAz, dAz / dt, 0.4);
      this.vEl = MathUtils.lerp(this.vEl, dEl / dt, 0.4);
    }
  },
  grab() {
    this.dragging = true;
    this.vAz = this.vEl = 0;
  },
  release(reduced: boolean) {
    this.dragging = false;
    if (reduced) this.vAz = this.vEl = 0;
  },
  step(dt: number, reduced: boolean) {
    if (!this.dragging) {
      const decay = Math.exp(-dt * 3.5);
      this.targetAz += this.vAz * dt;
      this.targetEl = clampEl(this.targetEl + this.vEl * dt);
      this.vAz *= decay;
      this.vEl *= decay;
    }
    // Reduced motion: the view follows the pointer directly, no easing or coasting.
    const f = reduced ? 1 : 1 - Math.exp(-dt * 10);
    this.az += (this.targetAz - this.az) * f;
    this.el += (this.targetEl - this.el) * f;
  },
  /** The current pose for the glide to start from; the orbit layer is then zero (the glide owns the path). */
  /**
   * The pose and its rates for the glide to start from (the glide then owns the camera; the orbit layer goes to zero).
   * The view eases towards the targets at 10/s (see step), so that gap × 10 is how fast the camera is moving now.
   */
  take() {
    const pose = {
      az: wrap(this.az),
      el: this.el,
      vAz: (this.targetAz - this.az) * 10,
      vEl: (this.targetEl - this.el) * 10,
      fit: orbitFit(this.az, this.tanHalfWidth),
    };
    this.reset();
    return pose;
  },
  reset() {
    this.az = this.el = this.targetAz = this.targetEl = this.vAz = this.vEl = 0;
    this.dragging = false;
  },
};

export const LOOK_LIMITS = { yaw: 12 * DEG, pitch: 6 * DEG };
const LOOK_IDLE_SECONDS = 2;

// Gaze spring rate (1/s): critically damped, so the view eases into a new aim from rest instead of jumping to full speed
// when the target leaps (the mouse re-entering at an edge); a 12° swing peaks near 20°/s and settles in about a second.
const LOOK_RATE = 4.5;

/** Helm look-around: gaze offset (positive yaw = right, positive pitch = up), sprung, back to centre when idle. */
export const look = {
  yaw: 0,
  pitch: 0,
  targetYaw: 0,
  targetPitch: 0,
  vYaw: 0,
  vPitch: 0,
  /** Seconds of frame time since the last input (frame time, so a slow frame rate cannot expire it early). */
  idleFor: Infinity,
  /** Mouse: the pointer's position (-1…1 across the viewport, y down) points the gaze. */
  point(nx: number, ny: number) {
    this.targetYaw = MathUtils.clamp(nx, -1, 1) * LOOK_LIMITS.yaw;
    this.targetPitch = -MathUtils.clamp(ny, -1, 1) * LOOK_LIMITS.pitch;
    this.idleFor = 0;
  },
  /** Touch: dragging pulls the view (drag right looks left); a full-width drag covers the whole range. */
  drag(dx: number, dy: number, width: number, height: number) {
    this.targetYaw = MathUtils.clamp(
      this.targetYaw - (dx / width) * 2 * LOOK_LIMITS.yaw,
      -LOOK_LIMITS.yaw,
      LOOK_LIMITS.yaw,
    );
    this.targetPitch = MathUtils.clamp(
      this.targetPitch + (dy / height) * 2 * LOOK_LIMITS.pitch,
      -LOOK_LIMITS.pitch,
      LOOK_LIMITS.pitch,
    );
    this.idleFor = 0;
  },
  /** Pointer left the window: ease back to the helm now. */
  leave() {
    this.idleFor = Infinity;
  },
  step(dt: number, reduced: boolean) {
    if (reduced) return this.reset(); // no look-around with reduced motion
    this.idleFor += dt;
    if (this.idleFor > LOOK_IDLE_SECONDS) this.targetYaw = this.targetPitch = 0;
    const k = LOOK_RATE;
    this.vYaw += (k * k * (this.targetYaw - this.yaw) - 2 * k * this.vYaw) * dt;
    this.vPitch += (k * k * (this.targetPitch - this.pitch) - 2 * k * this.vPitch) * dt;
    this.yaw += this.vYaw * dt;
    this.pitch += this.vPitch * dt;
  },
  reset() {
    this.yaw = this.pitch = this.targetYaw = this.targetPitch = this.vYaw = this.vPitch = 0;
    this.idleFor = Infinity;
  },
};

// Wheel physics: a gentle spring back to centre with light damping (ζ ≈ 0.65), critically damped with reduced motion.
const SPRING = 1.5;
const DAMPING = 1.6;

/**
 * The visitor's spin of the inner wheel group (rotation.z). From the helm the camera looks along +z, so a positive
 * rotation.z turns the wheel clockwise on screen: angle = -(pointer angle, counter-clockwise on screen).
 */
export const spin = {
  angle: 0,
  vel: 0,
  dragging: false,
  last: 0,
  /** Whether a viewport point (client px) is on the wheel; set by Interaction while the helm is mounted. */
  hits: (() => false) as (x: number, y: number) => boolean,
  /** `screenAngle`: pointer angle around the hub's screen position, counter-clockwise, radians. */
  grab(screenAngle: number) {
    this.dragging = true;
    this.last = screenAngle;
    this.vel = 0;
  },
  drag(screenAngle: number, dt: number) {
    const d = -wrap(screenAngle - this.last);
    this.last = screenAngle;
    this.angle += d;
    if (dt > 0) this.vel = MathUtils.lerp(this.vel, d / dt, 0.35);
  },
  release(reduced: boolean) {
    this.dragging = false;
    if (reduced) this.vel = 0; // no momentum
  },
  /** Keyboard / button mirror: +1 turns clockwise on screen (to starboard), -1 counter-clockwise. */
  turn(dir: 1 | -1, reduced: boolean) {
    if (reduced) this.angle += 0.35 * dir;
    else this.vel += 2.5 * dir;
  },
  /** Advances the spring (and, while held, lets the measured speed fall when the pointer pauses). */
  step(dt: number, reduced: boolean) {
    if (this.dragging) this.vel *= Math.exp(-dt * 6);
    else if (reduced) {
      // Reduced motion: no momentum or overshoot, just an eased return to centre.
      this.vel = 0;
      this.angle *= Math.exp(-dt * 0.8);
    } else {
      this.vel += (-SPRING * this.angle - DAMPING * this.vel) * dt;
      this.angle += this.vel * dt;
    }
  },
  reset() {
    this.angle = this.vel = 0;
    this.dragging = false;
  },
};

/**
 * The turning wheel's creak (a continuous loop): silent at rest, louder and higher as the wheel turns faster, so a
 * fast spin sounds like a fast spin instead of one sound repeated. Angular speed in rad/s.
 */
export function creakFor(speed: number) {
  return {
    volume: 0.5 * MathUtils.smoothstep(speed, 0.15, 5),
    rate: 0.75 + 0.5 * MathUtils.smoothstep(speed, 0, 6),
  };
}

export function resetControls() {
  orbit.reset();
  look.reset();
  spin.reset();
}
