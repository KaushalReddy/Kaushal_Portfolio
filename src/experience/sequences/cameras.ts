import { Vector3 } from "three";

// Framings in world coordinates of the ship at rest (bow +z; the helm hub stands at rest-world ≈ (0, 4.79, -8.6)).
export const ARRIVAL_CAMERA = { position: new Vector3(22, 12, -48), target: new Vector3(0, 11, -6), fov: 45 };
/**
 * First person at the helm: eye 1.65 m above the quarterdeck, 2.2 m behind the hub on the centreline (as far back as the
 * mizzen mast, 0.5 m behind the eye, allows), pitched 14° down with a 55° FOV so the whole wheel and its brass hub are
 * in frame without wide-angle stretching at the edges. The hub is 15.7° below the eye, so it sits just under the centre
 * of the screen (owner, 2026-10-23: was 12°, which left the wheel visibly low).
 */
export const HELM_CAMERA = {
  position: new Vector3(0, 5.41, -10.8),
  target: new Vector3(0, 5.41 - 10 * Math.tan((14 * Math.PI) / 180), -0.8),
  fov: 55,
};
/**
 * The sail reveal ends here (sequences/sailReveal.ts): 13 m up off the starboard quarter, clear of the mizzen, looking
 * across at the main topsail with the foremast beyond and open sky on both sides for the tech constellation. Nearly
 * level (6° up), so the horizon stays in frame and the sky backdrop's band is never looked past.
 */
export const MAST_CAMERA = { position: new Vector3(11, 13, -9), target: new Vector3(0, 14.5, 0.5), fov: 50 };

export type Shot = {
  from: Vector3;
  to: Vector3;
  aimFrom: Vector3;
  aimTo: Vector3;
  fov: number;
  /** FOV at the end of the move (a push), when it changes. */
  fovTo: number;
};
type V = [number, number, number];
const shot = (from: V, to: V, aimFrom: V, aimTo: V, fov = 45, fovTo = fov): Shot => ({
  from: new Vector3(...from),
  to: new Vector3(...to),
  aimFrom: new Vector3(...aimFrom),
  aimTo: new Vector3(...aimTo),
  fov,
  fovTo,
});
/**
 * The journey's cinematic shots (owner, 2026-10-29: a film of the ship from various angles, one achievement per
 * shot; sequences/journey.ts), in content order. In the ship's heading frame without the bob (x = port, y = up from
 * the sea, z = bow): each a camera move from `from` to `to` (round the ship: interpolated in angle and radius about her
 * middle, so a sweep is an orbit), aiming from `aimFrom` to `aimTo`: at her middle, so she stays centred in the frame
 * (owner, 2026-10-29). Every pose keeps ≥ 30 m from her middle and ≥ 5 m above the sea; neighbouring shots differ in
 * side, height and kind of move.
 */
export const JOURNEY_SHOTS: readonly Shot[] = [
  // Education: a three-quarter view off the starboard bow, rising towards the sails and opening up the horizon.
  shot([-30, 5, 34], [-34, 16, 38], [0, 10, 0], [0, 13, 0]),
  // Hackathons: tracking abeam to port, easing round to a three-quarter view off the port bow.
  shot([42, 7, -6], [32, 8, 30], [0, 10, 0], [0, 11, 0]),
  // Top 10: her bow, close (owner, 2026-10-29): from ahead off the port bow, where the hackathons shot ends, a
  // deliberate push in that drifts round towards her stem, so the glide on to her starboard quarter stays short.
  shot([20, 9, 54], [2, 7, 42], [0, 10, 0], [0, 10, 0], 42, 46),
  // Always building: from alongside to starboard, settling into her stern at 45° from above the starboard quarter
  // (owner, 2026-10-29); she lies at rest (no pull-back: the film ends on her lying still).
  shot([-44, 12, 4], [-32, 15, -32], [0, 9, 0], [0, 10, 0]),
  // A low orbit round her stern, port to starboard.
  shot([34, 5, -38], [-34, 5, -38], [0, 10, 0], [0, 10, 0]),
  // Bow-on, rising.
  shot([4, 5, 70], [4, 16, 62], [0, 13, 0], [0, 12, 0]),
];
/** The mast view as a still pose in her heading frame: where the camera glides on the way back to Skills. */
export const MAST_SHOT = shot(
  MAST_CAMERA.position.toArray(),
  MAST_CAMERA.position.toArray(),
  MAST_CAMERA.target.toArray(),
  MAST_CAMERA.target.toArray(),
  MAST_CAMERA.fov,
);
const mirror = (v: Vector3) => new Vector3(-v.x, v.y, v.z);
const MIRRORED = JOURNEY_SHOTS.map((s) => ({
  ...s,
  from: mirror(s.from),
  to: mirror(s.to),
  aimFrom: mirror(s.aimFrom),
  aimTo: mirror(s.aimTo),
}));

/**
 * The shot for the journey's entry `index` (undefined below 0). Past the end of the list it starts again mirrored to
 * the other side, then plain, …, so every entry gets a playable shot unlike its neighbours with no code change.
 */
export function shotFor(index: number): Shot | undefined {
  if (index < 0) return undefined;
  const n = JOURNEY_SHOTS.length;
  return (Math.floor(index / n) % 2 ? MIRRORED : JOURNEY_SHOTS)[index % n];
}
