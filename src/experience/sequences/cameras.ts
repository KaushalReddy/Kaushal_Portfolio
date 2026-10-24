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
