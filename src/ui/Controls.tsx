"use client";

import { skipSequence } from "@/experience/director";
import { useExp } from "@/experience/store";
import { reducedMotion } from "@/lib/motion";
import { spin } from "@/scene/controls";

// Sequences that play by themselves offer Skip. The sail reveal does not (owner, 2026-10-25): the visitor's own
// scroll or swipe drives it, and the Unfurl cue and ↓ keys play it for those who don't swipe.
const CINEMATIC = new Set(["enteringHelm", "departing", "docking", "contactApproach", "travelling"]);

const LIVE: Partial<Record<string, string>> = {
  enteringHelm: "Approaching the helm",
  intro: "At the helm",
  sailReveal: "Unfurling the sail",
  techExplore: "The sail is set. Technologies are shown around the mast.",
  departing: "Setting sail.",
  voyage: "Under way. Arrived at the journey.",
  travelling: "Changing section.",
  docking: "Sailing to the project island.",
  island:
    "The ship lies docked at the project island. Choose a district, or drag, scroll or use the arrow keys to look all round.",
  district: "Exploring a project district. Choose a landmark.",
  checkpoint: "A project landmark and the feature it stands for.",
  contact: "Arrived at the contact horizon.",
};

// DOM mirrors of 3D interactions (keyboard, screen readers, tests). data-exp-state exposes the machine state.
export function Controls() {
  const name = useExp((s) => s.state.name);
  const islandReady = useExp((s) => s.islandReady);
  const dispatch = useExp((s) => s.dispatch);
  const button =
    "rounded-full border border-white/70 bg-white/75 px-5 py-2.5 text-sm font-semibold text-[#0b2a45] shadow-sm backdrop-blur-md transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b2a45]";

  return (
    // The bar spans the width; only its buttons take pointer input, so drags near the bottom still reach the canvas.
    <div
      data-exp-state={name}
      data-island-ready={islandReady}
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--safe-b)+2rem)] z-10 flex justify-center gap-3 px-4 *:pointer-events-auto"
    >
      <p className="sr-only" aria-live="polite">
        {LIVE[name] ?? ""}
      </p>
      {name === "arrival" && (
        <button
          className={`${button} tracking-[0.18em] uppercase active:scale-95`}
          onClick={() => dispatch({ type: "BEGIN_VOYAGE" })}
        >
          Begin Voyage
        </button>
      )}
      {name === "intro" && (
        // DOM mirror of the wheel for keyboard users: ←/→ turn it; shown when focused (pointer users drag the wheel).
        <button
          className={`${button} sr-only focus:not-sr-only`}
          aria-label="Turn the wheel"
          aria-keyshortcuts="ArrowLeft ArrowRight"
          aria-describedby="wheel-hint"
          onClick={() => spin.turn(1, reducedMotion())}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            spin.turn(e.key === "ArrowLeft" ? -1 : 1, reducedMotion());
          }}
        >
          Turn the wheel
          <span id="wheel-hint" className="sr-only">
            Use the left and right arrow keys.
          </span>
        </button>
      )}
      {CINEMATIC.has(name) && (
        <button className={button} onClick={skipSequence}>
          Skip
        </button>
      )}
      {name === "techExplore" && (
        // The voyage begins (sequences/setSail.ts): small, in the clear bottom-right corner, apart from the
        // technology descriptions. The machine ignores a repeat once departing, so a double tap starts it once.
        <button
          className="fixed right-[calc(var(--safe-r)+1rem)] bottom-[calc(var(--safe-b)+1.25rem)] flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-[#8BE0EC]/40 bg-[#0B3048]/55 px-5 py-2 text-[0.75rem] font-semibold tracking-[0.2em] text-[#DCEAF2] uppercase backdrop-blur-sm transition-colors hover:border-[#8BE0EC]/80 hover:text-[#F5FAFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8BE0EC] active:scale-95 sm:right-[calc(var(--safe-r)+2.5rem)] sm:bottom-[calc(var(--safe-b)+1.75rem)] lg:right-[calc(var(--safe-r)+3.5rem)]"
          onClick={() => dispatch({ type: "SET_SAIL" })}
        >
          Set Sail
        </button>
      )}
    </div>
  );
}
