import { heightAt, swellHeight } from "../ocean/waves";

/** Hull sample points (ship-local metres, bow +z, port +x), symmetric so the plane fit below needs no matrix solve. */
export const PROBES: readonly [number, number][] = [
  [0, 13],
  [0, -13],
  [3.6, 7],
  [-3.6, 7],
  [3.6, -7],
  [-3.6, -7],
  [3.6, 0],
  [-3.6, 0],
];
/** Sinks the model so the waterline sits at the hull's paint line. */
export const DRAFT = 1.8;
/** Damping rate towards the target pose: higher follows the water more tightly. */
export const INERTIA = 1.6;
// A 9 m beam resists rolling more than the local surface slope implies; halving keeps a calm-sea roll under ~5°.
const ROLL_RESPONSE = 0.5;

const SUM_XX = PROBES.reduce((s, [x]) => s + x * x, 0);
const SUM_ZZ = PROBES.reduce((s, [, z]) => s + z * z, 0);

/** Pose from water heights at PROBES: least-squares plane h = a + b·x + c·z (Σx = Σz = Σxz = 0 by symmetry). */
export function poseFromHeights(h: ArrayLike<number>) {
  let a = 0;
  let b = 0;
  let c = 0;
  PROBES.forEach(([x, z], i) => {
    a += h[i] / PROBES.length;
    b += (x * h[i]) / SUM_XX;
    c += (z * h[i]) / SUM_ZZ;
  });
  return {
    y: a - DRAFT,
    pitch: -Math.atan(c), // rotation.x: positive dips the bow
    roll: ROLL_RESPONSE * Math.atan(b), // rotation.z: positive lifts port
  };
}

const heights = new Float64Array(PROBES.length);

/** Pose the hull settles towards at time t on the Gerstner sea; Ship.tsx damps towards it to give the hull inertia. */
export function targetPose(t: number, waves: number) {
  PROBES.forEach(([x, z], i) => (heights[i] = heightAt(x, z, t, waves)));
  return poseFromHeights(heights);
}

const withSwell = new Float64Array(PROBES.length);

/** Pose from GPU FFT heights at PROBES (read back at `t`, which excludes the swell): adds the shared swell. */
export function poseFromFFT(heights: ArrayLike<number>, t: number) {
  PROBES.forEach(([x, z], i) => (withSwell[i] = heights[i] + swellHeight(x, z, t)));
  return poseFromHeights(withSwell);
}
