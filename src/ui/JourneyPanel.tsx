"use client";

import { useEffect, useRef } from "react";
import { journey } from "@/content/journey";
import { projects } from "@/content/projects";
import type { JourneyEntry } from "@/content/types";
import { nearestMilestone, voyage } from "@/experience/route";
import { useExp } from "@/experience/store";

// The learning journey's panel (docs/PLAN.md Phase 5): the milestone the ship lies at, with Previous / Next sailing to
// the neighbouring markers (←/→ too) and, after the last, on to the projects. Only confirmed facts render: a null field
// is simply not shown. Closing the details (×, Esc) keeps Previous / Next, counted from where the ship lies.

const KIND: Record<JourneyEntry["kind"], string> = {
  education: "Education",
  hackathon: "Hackathon",
  achievement: "Achievement",
  growth: "Growth",
};
const ROLE: Record<NonNullable<JourneyEntry["role"]>, string> = {
  participant: "Participant",
  "team-lead": "Team lead",
};

const control =
  "flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-medium tracking-[0.18em] text-[#8BE0EC] uppercase hover:text-[#F5FAFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8BE0EC]";

export function JourneyPanel() {
  const state = useExp((s) => s.state);
  const dispatch = useExp((s) => s.dispatch);
  const open = state.name === "voyage" ? state.milestone : undefined;
  const at = state.name === "voyage" ? (open ?? nearestMilestone(voyage.u).id) : undefined;
  const index = journey.findIndex((e) => e.id === at);

  useEffect(() => {
    if (index < 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, [popover]")) return;
      if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "Escape") dispatch({ type: "CLOSE" });
    };
    const step = (d: number) => {
      const to = journey[index + d];
      if (to) dispatch({ type: "NAVIGATE", target: "journey", milestone: to.id });
      else if (d > 0) dispatch({ type: "NAVIGATE", target: "projects" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, dispatch]);

  if (index < 0) return null;
  const prev = journey[index - 1];
  const next = journey[index + 1];
  const entry: JourneyEntry = journey[index];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--safe-b)+1.25rem)] z-10 flex flex-col items-center gap-2 px-4 sm:bottom-[calc(var(--safe-b)+1.75rem)]">
      {open && (
        <section
          key={entry.id}
          aria-labelledby="milestone-name"
          className="pointer-events-auto w-[min(26rem,calc(100vw-2rem))] motion-safe:animate-rise rounded-md border border-[#8BE0EC]/30 bg-[#0B3048]/80 py-2.5 pr-1.5 pl-3.5 text-[#DCEAF2] backdrop-blur-md"
        >
          <Details entry={entry} onClose={() => dispatch({ type: "CLOSE" })} />
        </section>
      )}
      <nav
        aria-label="Journey"
        className="pointer-events-auto flex items-center gap-1 rounded-full bg-[#0B3048]/70 px-1 backdrop-blur-md"
      >
        {prev && (
          <button
            type="button"
            className={control}
            onClick={() => dispatch({ type: "NAVIGATE", target: "journey", milestone: prev.id })}
            aria-label={`Previous: ${prev.name}`}
          >
            <span aria-hidden>←</span> Previous
          </button>
        )}
        <span
          className="px-2 text-[0.7rem] tracking-[0.14em] text-[#DCEAF2]/80 tabular-nums"
          aria-live="polite"
        >
          {index + 1} / {journey.length}
        </span>
        {!open && (
          <button
            type="button"
            className={control}
            onClick={() => dispatch({ type: "SELECT", id: entry.id })}
          >
            {entry.name}
          </button>
        )}
        <button
          type="button"
          className={control}
          onClick={() =>
            dispatch(
              next
                ? { type: "NAVIGATE", target: "journey", milestone: next.id }
                : { type: "NAVIGATE", target: "projects" },
            )
          }
          aria-label={next ? `Next: ${next.name}` : "On to the projects"}
        >
          {next ? "Next" : "Projects"} <span aria-hidden>→</span>
        </button>
      </nav>
    </div>
  );
}

/** Name, kind and only the confirmed details. Focus moves to the name for screen readers. */
function Details({ entry, onClose }: { entry: JourneyEntry; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const facts = [
    entry.role && ROLE[entry.role],
    entry.date,
    entry.location,
    entry.outcome?.type === "ranking" ? entry.outcome.detail : null,
    entry.outcome?.type === "grade" && entry.outcome.semester ? `As of ${entry.outcome.semester}` : null,
  ].filter((f): f is string => Boolean(f));
  const linked = projects.filter((p) => (entry.projects as readonly string[]).includes(p.id));
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="pt-1.5">
          <p className="text-[0.62rem] font-semibold tracking-[0.16em] text-[#8BE0EC] uppercase">
            {KIND[entry.kind]}
          </p>
          <h2
            ref={heading}
            id="milestone-name"
            tabIndex={-1}
            className="text-sm font-semibold tracking-[0.06em] text-[#F5FAFF] outline-none"
          >
            {entry.name}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${entry.name}`}
          className="-mt-1 flex size-11 shrink-0 items-center justify-center rounded-full text-lg text-[#8BE0EC] hover:bg-white/10 hover:text-[#F5FAFF] focus-visible:outline-2 focus-visible:outline-[#8BE0EC]"
        >
          <span aria-hidden>×</span>
        </button>
      </div>
      {facts.length > 0 && <p className="pr-2 text-[0.78rem] text-[#DCEAF2]/85">{facts.join(" · ")}</p>}
      {entry.summary && <p className="mt-1 pr-2 pb-0.5 text-[0.82rem] leading-relaxed">{entry.summary}</p>}
      {linked.length > 0 && (
        <p className="mt-1 pr-2 text-[0.78rem]">
          <span className="text-[#8BE0EC]">Projects: </span>
          {linked.map((p) => p.name).join(", ")}
        </p>
      )}
    </>
  );
}
