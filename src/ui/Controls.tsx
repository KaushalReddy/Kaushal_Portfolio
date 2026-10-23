"use client";

import { skipSequence } from "@/experience/director";
import { useExp } from "@/experience/store";
import { reducedMotion } from "@/lib/motion";
import { spin } from "@/scene/controls";

const CINEMATIC = new Set([
  "enteringHelm",
  "sailReveal",
  "departing",
  "docking",
  "contactApproach",
  "travelling",
]);

// DOM mirrors of 3D interactions (keyboard, screen readers, tests). data-exp-state exposes the machine state.
export function Controls() {
  const name = useExp((s) => s.state.name);
  const dispatch = useExp((s) => s.dispatch);
  const button =
    "rounded-full border border-white/70 bg-white/75 px-5 py-2.5 text-sm font-semibold text-[#0b2a45] shadow-sm backdrop-blur-md transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b2a45]";

  return (
    // The bar spans the width; only its buttons take pointer input, so drags near the bottom still reach the canvas.
    <div
      data-exp-state={name}
      className="pointer-events-none fixed inset-x-0 bottom-8 z-10 flex justify-center gap-3 px-4 *:pointer-events-auto"
    >
      <p className="sr-only" aria-live="polite">
        {name === "enteringHelm" ? "Approaching the helm" : name === "intro" ? "At the helm" : ""}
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
    </div>
  );
}
