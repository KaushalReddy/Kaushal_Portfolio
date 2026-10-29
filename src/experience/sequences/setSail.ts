import gsap from "gsap";
import type { Cue } from "@/audio/audio";
import { FOLLOW_CAMERA, rig } from "@/scene/CameraRig";
import { dissolve } from "@/scene/ship/dissolve";
import { sail } from "@/scene/ship/sail";
import { constellation } from "@/scene/tech/icons";
import { voyage } from "../route";
import { revealUi } from "./sailReveal";
import { destinationU, passage } from "./travel";

// The departure (docs/PLAN.md Phase 4): the wind catches the sail, the ship gathers way along the route to the first
// station, the camera blends from the mast view into the follow view and the tech constellation falls away behind.
// GSAP owns route progress (voyage.u); the ship, camera follow, wake and sailing sound all derive from it.

/** Seconds of anticipation (rope groan, gust, the sail filling) before the ship starts to move. */
export const ANTICIPATION = 0.9;
/** Metres the camera's path may come within the rigging during a blend: the proximity dissolve covers it. */
const DISSOLVE = 1.2;

/** Adds the blend into the follow view (from wherever the camera is) to `tl` at `at`, over `duration` seconds. */
export function toFollow(tl: gsap.core.Timeline, at: number, duration: number) {
  tl.to(
    rig,
    {
      follow: 1,
      fov: FOLLOW_CAMERA.fov,
      duration,
      ease: "power2.inOut",
      onUpdate: () => (dissolve.value = DISSOLVE * Math.sin(Math.PI * rig.follow)),
    },
    at,
  );
}

export function setSail(play: (cue: Cue) => void) {
  const tl = gsap
    .timeline()
    .call(() => play("ropeTension"), [], 0)
    .call(() => play("windGust"), [], 0.25)
    // The canvas fills past full as the gust hits, then settles; the braces were hauled taut in the reveal.
    .to(sail.belly, { value: 1.14, duration: 0.6, ease: "power2.out" }, 0.25)
    .to(sail.belly, { value: 1, duration: 1.4, ease: "sine.inOut" }, 0.85)
    .to(constellation, { depart: 1, duration: 1.2, ease: "power2.out" }, 0.1); // mostly gone before the camera moves off
  // Home after a voyage she lies facing back the way she came: she comes about first (travel.ts passage).
  passage(tl, destinationU("journey"), ANTICIPATION); // to the first milestone
  toFollow(tl, 0.5, 4);
  return tl;
}

/** Reduced motion: a short veiled cut to the ship lying at the first station, seen from the follow view. */
export function setSailCut(play: (cue: Cue) => void) {
  return veiledCut(() => {
    voyage.u = destinationU("journey");
    voyage.side = 0;
    voyage.facing = 1;
    rig.follow = 1;
    rig.fov = FOLLOW_CAMERA.fov;
    constellation.depart = 1;
    dissolve.value = 0;
    play("windGust");
  });
}

/** Dips under the veil (ui/RevealInput), applies `land`, comes back. */
export function veiledCut(land: () => void) {
  return gsap
    .timeline()
    .to(revealUi, { veil: 1, duration: 0.35, ease: "power1.in" })
    .call(land)
    .to(revealUi, { veil: 0, duration: 0.45, ease: "power1.out" });
}
