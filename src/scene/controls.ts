import { MathUtils, Vector3 } from "three";
import { ARRIVAL_CAMERA } from "@/experience/sequences/enteringHelm";

// The visitor's camera and wheel layers (docs/PLAN.md "Interactive helm"). Pure state + step functions, no DOM:
// Interaction.tsx feeds pointer input and steps them in useFrame; CameraRig sums the camera layers; unit-tested.

const DEG = Math.PI / 180;
/** Angle wrapped to (-π, π]. */
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Orbit pivot: the ship's centre at the waterline (rest-world). */
export const ORBIT_PIVOT = new Vector3(0, 0, -6);
/** Full 360° around the ship (owner decision 2026-10-22, was ±60°); elevation stays above the water. */
export const ORBIT_LIMITS = { minElevation: 5 * DEG, maxElevation: 35 * DEG };
/** Elevation of the arrival framing above the pivot (≈ 14°); orbit elevation offsets are relative to it. */
// A function, not a constant: enteringHelm.ts imports this module, so ARRIVAL_CAMERA is not ready at load time.
export function arrivalElevation() {
  const d = ARRIVAL_CAMERA.position.clone().sub(ORBIT_PIVOT);
  return Math.atan2(d.y, Math.hypot(d.x, d.z));
}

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
    ORBIT_LIMITS.minElevation - arrivalElevation(),
    ORBIT_LIMITS.maxElevation - arrivalElevation(),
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
  /** The current pose for the glide to start from; the orbit layer is then zero (the glide owns the path). */
  take() {
    const pose = { az: wrap(this.az), el: this.el }; // unwinds the short way round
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

/** Helm look-around: gaze offset (positive yaw = right, positive pitch = up), damped, back to centre when idle. */
export const look = {
  yaw: 0,
  pitch: 0,
  targetYaw: 0,
  targetPitch: 0,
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
  /** Pointer left the window: drift back now. */
  idle() {
    this.idleFor = Infinity;
  },
  step(dt: number, reduced: boolean) {
    if (reduced) return this.reset(); // no look-around with reduced motion
    this.idleFor += dt;
    if (this.idleFor > LOOK_IDLE_SECONDS) this.targetYaw = this.targetPitch = 0;
    const f = 1 - Math.exp(-dt * 3);
    this.yaw += (this.targetYaw - this.yaw) * f;
    this.pitch += (this.targetPitch - this.pitch) * f;
  },
  reset() {
    this.yaw = this.pitch = this.targetYaw = this.targetPitch = 0;
    this.idleFor = Infinity;
  },
};

// Wheel physics: a gentle spring back to centre with light damping (ζ ≈ 0.65), critically damped with reduced motion.
const SPRING = 1.5;
const DAMPING = 1.6;
const CREAK = { minSpeed: 0.8, travel: 0.7, minGap: 0.4 };

/**
 * The visitor's spin of the inner wheel group (rotation.z). From the helm the camera looks along +z, so a positive
 * rotation.z turns the wheel clockwise on screen: angle = -(pointer angle, counter-clockwise on screen).
 */
export const spin = {
  angle: 0,
  vel: 0,
  dragging: false,
  last: 0,
  travelled: 0,
  lastCreak: -Infinity,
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
  /** Advances the spring; returns true when a creak should play (rate-limited by angular speed and travel). */
  step(dt: number, now: number, reduced: boolean) {
    if (!this.dragging && reduced) {
      // Reduced motion: no momentum or overshoot, just an eased return to centre.
      this.vel = 0;
      this.angle *= Math.exp(-dt * 0.8);
    } else if (!this.dragging) {
      this.vel += (-SPRING * this.angle - DAMPING * this.vel) * dt;
      this.angle += this.vel * dt;
    }
    const speed = Math.abs(this.vel);
    this.travelled += speed * dt;
    if (speed > CREAK.minSpeed && this.travelled > CREAK.travel && now - this.lastCreak > CREAK.minGap) {
      this.travelled = 0;
      this.lastCreak = now;
      return true;
    }
    if (speed < CREAK.minSpeed) this.travelled = 0;
    return false;
  },
  reset() {
    this.angle = this.vel = this.travelled = 0;
    this.dragging = false;
    this.lastCreak = -Infinity;
  },
};

export function resetControls() {
  orbit.reset();
  look.reset();
  spin.reset();
}
