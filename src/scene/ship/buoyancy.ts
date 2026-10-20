import { heightAt } from "../ocean/waves";

// Ship-local metres (bow +z, port +x): probes for pitch (bow/stern) and roll (port/starboard).
const HALF_LENGTH = 13;
const HALF_BEAM = 3.6;
/** Sinks the model so the waterline sits at the hull's paint line. */
export const DRAFT = 1.8;
/** Damping rate towards the target pose: higher follows the water more tightly. */
export const INERTIA = 1.6;
// A 9 m beam resists rolling more than the local surface slope implies; halving keeps a calm-sea roll under ~5°.
const ROLL_RESPONSE = 0.5;

/** Pose the hull settles towards at time t; Ship.tsx damps towards it to give the hull inertia. */
export function targetPose(t: number, waves: number) {
  const bow = heightAt(0, HALF_LENGTH, t, waves);
  const stern = heightAt(0, -HALF_LENGTH, t, waves);
  const port = heightAt(HALF_BEAM, 0, t, waves);
  const starboard = heightAt(-HALF_BEAM, 0, t, waves);
  return {
    y: (bow + stern + port + starboard) / 4 - DRAFT,
    pitch: Math.atan2(stern - bow, 2 * HALF_LENGTH), // rotation.x: positive dips the bow
    roll: ROLL_RESPONSE * Math.atan2(port - starboard, 2 * HALF_BEAM), // rotation.z: positive lifts port
  };
}
