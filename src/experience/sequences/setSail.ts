import gsap from "gsap";
import type { Cue } from "@/audio/audio";
import { sail } from "@/scene/ship/sail";
import { constellation } from "@/scene/tech/icons";
import { ROUTE_LENGTH, onRoute, voyage } from "../route";
import { revealUi } from "./sailReveal";

// The departure (docs/PLAN.md Phase 4, shortened in Phase 5): the wind catches the sail and the tech constellation falls
// away, then straight into the journey's film (owner, 2026-10-29: "as soon as I click Set Sail the cinematic view
// should appear"), whose first shot glides in from the mast view while she gathers way (sequences/journey.ts).

/** Seconds of the departure (rope groan, gust, the sail filling) before the film begins. */
export const ANTICIPATION = 0.9;
/** Metres she covers in it, gathering way from rest (≈ 1.5 m/s by its end). */
const GATHER = 0.7;

export function setSail(play: (cue: Cue) => void) {
  return (
    gsap
      .timeline()
      .call(() => play("ropeTension"), [], 0)
      .call(() => play("windGust"), [], 0.25)
      // The canvas fills past full as the gust hits, then settles (on its own, while the film begins); the braces were
      // hauled taut in the reveal.
      .to(sail.belly, { value: 1.14, duration: 0.6, ease: "power2.out" }, 0.25)
      .call(() => void gsap.to(sail.belly, { value: 1, duration: 1.4, ease: "sine.inOut" }), [], ANTICIPATION)
      .to(constellation, { depart: 1, duration: ANTICIPATION, ease: "power2.out" }, 0.1)
      // She starts sailing at the click (owner, 2026-10-29), gathering way from rest; the film's first shot carries
      // straight on from the speed she has reached (sequences/journey.ts).
      .to(
        voyage,
        { u: voyage.u + (onRoute() ? GATHER : 0) / ROUTE_LENGTH, duration: ANTICIPATION, ease: "power2.in" },
        0,
      )
  );
}

/** Reduced motion: the gust, the constellation gone at once, then the film's still first shot. */
export function setSailCut(play: (cue: Cue) => void) {
  return gsap.timeline().call(() => {
    constellation.depart = 1;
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
