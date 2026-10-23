import { MathUtils, Vector3 } from "three";

// Sun shadows (owner, 2026-10-23): on for the quality steps that can afford them, off below, always faded (never
// toggled), and stable on the moving ship. Pure helpers, unit-tested; Environment.tsx applies them to the light.

/** Seconds for a full 0 → 1 (or 1 → 0) fade; a partial fade takes its share of that. */
export const FADE_SECONDS = 1.5;

/**
 * light.shadow.intensity easing towards the step's target. A new target mid-fade continues from the current value.
 * The map is drawn while the value or the target is above 0; a fade-in from 0 first holds at 0 for one frame so a
 * fresh map is drawn before any shadow shows.
 */
export class ShadowFade {
  value: number;
  private from: number;
  private to: number;
  private t = 0;
  private primed = true;

  constructor(target: number) {
    this.value = this.from = this.to = target;
  }

  /** Advances by `dt` seconds towards `target`; returns whether the shadow map must be drawn this frame. */
  update(target: number, dt: number) {
    if (target !== this.to) {
      if (this.value === 0 && target > 0) this.primed = false;
      this.from = this.value;
      this.to = target;
      this.t = 0;
    }
    if (!this.primed) {
      this.primed = true; // this frame draws the map at intensity 0
      return true;
    }
    const duration = FADE_SECONDS * Math.abs(this.to - this.from);
    this.t += dt;
    this.value =
      this.t >= duration
        ? this.to
        : MathUtils.lerp(this.from, this.to, MathUtils.smoothstep(this.t / duration, 0, 1));
    return this.value > 0 || this.to > 0;
  }
}

const UP = new Vector3(0, 1, 0);
const right = new Vector3();
const up = new Vector3();

/**
 * Moves `centre` (the point the shadow camera looks at) to the nearest whole shadow-map texel across the light, so
 * the shadow-map grid never swims as the frustum follows the ship. `toLight` is the unit direction towards the sun;
 * the basis matches the shadow camera's lookAt (world up). Depth along the light is left as is.
 */
export function snapToTexels(centre: Vector3, toLight: Vector3, texel: number, out = new Vector3()) {
  right.crossVectors(UP, toLight).normalize();
  up.crossVectors(toLight, right);
  const u = Math.round(centre.dot(right) / texel) * texel;
  const v = Math.round(centre.dot(up) / texel) * texel;
  const w = centre.dot(toLight);
  return out
    .copy(right)
    .multiplyScalar(u)
    .addScaledVector(up, v)
    .addScaledVector(toLight, w);
}

/** The light-space basis (right, up) used by `snapToTexels`, for tests. */
export function lightBasis(toLight: Vector3) {
  const r = new Vector3().crossVectors(UP, toLight).normalize();
  return { right: r, up: new Vector3().crossVectors(toLight, r) };
}
