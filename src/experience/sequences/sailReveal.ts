import gsap from "gsap";
import { MathUtils, QuadraticBezierCurve3, Vector3 } from "three";
import type { Cue } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";
import { dissolve } from "@/scene/ship/dissolve";
import { BRACE_SLACK, braces } from "@/scene/ship/ropes";
import { furlSail, sail } from "@/scene/ship/sail";
import { constellation } from "@/scene/tech/icons";
import { HELM_CAMERA, MAST_CAMERA } from "./cameras";

// The sail reveal (docs/PLAN.md "Experience flow" 4): one timeline the visitor scrubs by scrolling (paused, its
// progress tweened by the director) or plays (Unfurl cue, keys, commit). The camera rises from the helm to the mast
// while the intro fades, the braces haul taut, the main topsail falls and fills, and the tech constellation
// materialises as it does. The ship never moves.

/** DOM-side values the reveal owns: the intro's opacity and, for reduced motion, a veil over the cut (0 … 1). */
export const revealUi = { intro: 1, veil: 0, mist: 0 };

/** Moments on the timeline (seconds at play speed). */
export const REVEAL_LABELS = {
  ropesTight: 1.9,
  haul: 2.6,
  unfurl: 2.9,
  catchWind: 5.4,
  iconsAppear: 6.0, // once the sail has caught the wind: MY STACK, then the links draw out and the nodes arrive
} as const;
const CAMERA_SECONDS = 3.4;
const ICON_SECONDS = 3;

/** Cues sound the first time the playhead crosses their moment going forward; scrubbing back never replays them. */
const CUES: [number, Cue][] = [
  [REVEAL_LABELS.ropesTight, "pulley"],
  [REVEAL_LABELS.haul, "ropeTension"],
  [REVEAL_LABELS.catchWind, "windGust"],
  [REVEAL_LABELS.iconsAppear + 0.3, "techAppear"], // one shimmer for the whole group, as MY STACK appears
];

// Rises out over the starboard quarter (clear of the mizzen sail) and up to the mast framing.
const path = new QuadraticBezierCurve3(
  HELM_CAMERA.position.clone(),
  new Vector3(6, 7.5, -13),
  MAST_CAMERA.position.clone(),
);
const DISSOLVE = 1.2; // metres: shrouds and the mizzen's leech dissolve as the camera passes through them

/** Camera along the rise: position, aim, FOV and the proximity dissolve, all from one progress p (0 … 1). */
export function placeRevealCamera(p: number) {
  path.getPoint(p, rig.position);
  rig.target.lerpVectors(HELM_CAMERA.target, MAST_CAMERA.target, p);
  rig.fov = MathUtils.lerp(HELM_CAMERA.fov, MAST_CAMERA.fov, p);
  rig.anchor = 1; // on deck throughout: the camera rides with the ship
  dissolve.value = DISSOLVE * Math.sin(Math.PI * p); // 0 at both ends
}

export function sailReveal(play: (cue: Cue) => void) {
  const shot = { p: 0 };
  const L = REVEAL_LABELS;
  const tl = gsap.timeline({ paused: true });
  for (const [name, at] of Object.entries(L)) tl.addLabel(name, at);
  tl.to(
    shot,
    { p: 1, duration: CAMERA_SECONDS, ease: "power2.inOut", onUpdate: () => placeRevealCamera(shot.p) },
    0,
  )
    .to(revealUi, { intro: 0, duration: 0.9, ease: "power1.out" }, 0)
    .fromTo(braces.slack, { value: BRACE_SLACK }, { value: 0, duration: 1, ease: "power2.in" }, L.ropesTight)
    .fromTo(sail.unfurl, { value: 0 }, { value: 1, duration: 3, ease: "sine.inOut" }, L.unfurl)
    .fromTo(sail.luff, { value: 0 }, { value: 0.07, duration: 0.7, ease: "sine.out" }, L.unfurl)
    .to(sail.luff, { value: 0, duration: 0.6, ease: "sine.in" }, L.catchWind)
    .fromTo(sail.belly, { value: 0.2 }, { value: 1.15, duration: 0.8, ease: "power2.out" }, L.catchWind)
    .to(sail.belly, { value: 1, duration: 0.8, ease: "sine.inOut" }, L.catchWind + 0.8)
    .fromTo(constellation, { reveal: 0 }, { reveal: 1, duration: ICON_SECONDS, ease: "none" }, L.iconsAppear);
  // The timeline's own onUpdate (never replayed by a skip, and suppressed by progress(1, true)): no stray cues.
  const fired = new Set<Cue>();
  let last = 0;
  tl.eventCallback("onUpdate", () => {
    const t = tl.time();
    for (const [at, cue] of CUES) {
      if (!fired.has(cue) && last < at && t >= at) {
        fired.add(cue);
        play(cue);
      }
    }
    last = t;
  });
  placeRevealCamera(0);
  return tl;
}

/**
 * Reduced motion: no camera flight; the view dips under a short veil and comes back on the finished reveal. Plays at
 * once (there is no scrubbing with reduced motion).
 */
export function sailRevealCut(play: (cue: Cue) => void) {
  return gsap
    .timeline()
    .to(revealUi, { veil: 1, intro: 0, duration: 0.35, ease: "power1.in" })
    .call(() => revealEndPose())
    .call(() => play("techAppear"))
    .fromTo(revealUi, { veil: 1 }, { veil: 0, duration: 0.45, ease: "power1.out", immediateRender: false }); // after the end pose (which clears it)
}

/**
 * The reveal's end state, for a direct jump (navigation to Skills, reduced motion). `camera: false` leaves the camera
 * where it is (navigation to a later station); `icons: false` leaves the constellation hidden.
 */
export function revealEndPose({ camera = true, icons = true } = {}) {
  if (camera) {
    placeRevealCamera(1);
    rig.look.yaw = rig.look.pitch = 0;
  }
  dissolve.value = 0;
  braces.slack.value = 0;
  sail.unfurl.value = 1;
  sail.belly.value = 1;
  sail.luff.value = 0;
  constellation.reveal = icons ? 1 : 0;
  revealUi.intro = 0;
  revealUi.veil = 0;
}

/** Back to the furled ship of the arrival (RESTART). */
export function resetReveal() {
  furlSail();
  braces.slack.value = BRACE_SLACK;
  constellation.reveal = 0;
  constellation.depart = 0;
  constellation.hover = -1;
  revealUi.intro = 1;
  revealUi.veil = 0;
}
