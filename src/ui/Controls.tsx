"use client";

import { skipSequence } from "@/experience/director";
import { useExp } from "@/experience/store";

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
    <div data-exp-state={name} className="fixed inset-x-0 bottom-8 z-10 flex justify-center gap-3 px-4">
      <p className="sr-only" aria-live="polite">
        {name === "enteringHelm" ? "Approaching the helm" : name === "intro" ? "At the helm" : ""}
      </p>
      {name === "arrival" && (
        <button className={button} onClick={() => dispatch({ type: "BEGIN_VOYAGE" })}>
          Begin Voyage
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
