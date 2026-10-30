"use client";

import { useEffect, useState } from "react";
import { journey } from "@/content/journey";
import { projects } from "@/content/projects";
import type { JourneyEntry } from "@/content/types";
import { setJourneyPaused } from "@/experience/director";
import { useExp } from "@/experience/store";
import { reducedMotion } from "@/lib/motion";

// The journey's title cards (docs/PLAN.md Phase 5; owner, 2026-10-29): over each cinematic shot of the ship
// (sequences/journey.ts), the achievement in film type: its kind in small caps, the name in the serif, a brass rule,
// then only confirmed facts (a null field is simply not shown). The film advances by itself; Pause stops it
// (WCAG 2.2.2), Previous / Next and ←/→ step. Reduced motion starts paused.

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

const shadow = "[text-shadow:0_1px_2px_rgb(11_48_72/0.65),0_0_16px_rgb(11_48_72/0.45)]";
const control =
  "flex size-11 items-center justify-center rounded-full text-[#8BE0EC] hover:bg-white/10 hover:text-[#F5FAFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8BE0EC]";

export function JourneyReel() {
  const state = useExp((s) => s.state);
  const index = state.name === "voyage" ? journey.findIndex((e) => e.id === state.milestone) : -1;
  // Mounted only while the journey shows, so each visit starts afresh.
  return index >= 0 ? <Reel index={index} /> : null;
}

function Reel({ index }: { index: number }) {
  const dispatch = useExp((s) => s.dispatch);
  // Each visit starts playing (paused with reduced motion).
  const [paused, setPaused] = useState(reducedMotion);
  useEffect(() => setJourneyPaused(reducedMotion()), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, [popover]")) return;
      if (e.key === "ArrowRight") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
    };
    const go = (i: number) => {
      if (journey[i]) dispatch({ type: "SELECT", id: journey[i].id });
      else if (i >= journey.length) dispatch({ type: "NAVIGATE", target: "projects" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, dispatch]);

  const entry: JourneyEntry = journey[index];
  const prev = journey[index - 1];
  const next = journey[index + 1];
  const toggle = () => {
    setPaused(!paused);
    setJourneyPaused(!paused);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10">
      {/* Low fades under the type (top left and bottom), so it reads over sea and sky alike; no card. */}
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[45%] bg-linear-to-t from-[#0B3048]/50 to-transparent"
      />
      <div
        aria-hidden
        className="absolute top-0 left-0 h-28 w-[min(30rem,80vw)] bg-radial-[at_0%_0%] from-[#0B3048]/35 to-transparent to-70%"
      />
      <section
        key={entry.id}
        aria-labelledby="journey-title"
        aria-live="polite"
        className={`absolute inset-0 ${shadow}`}
      >
        {/* Upper left: the category and where this entry stands, from the data. */}
        <p className="absolute top-[calc(var(--safe-t)+1.4rem)] left-[calc(var(--safe-l)+1.25rem)] text-[0.7rem] font-semibold tracking-[0.3em] text-[#8BE0EC] uppercase motion-safe:animate-rise sm:top-[calc(var(--safe-t)+2rem)] sm:left-[calc(var(--safe-l)+2.5rem)] lg:left-[calc(var(--safe-l)+3.5rem)]">
          {KIND[entry.kind]}
          <span className="text-[#DCEAF2]/75">
            {" "}
            · {index + 1} of {journey.length}
          </span>
        </p>
        {/* Lower left: the title, a short gold rule, the supporting line, then only confirmed details. */}
        <div className="absolute bottom-[calc(var(--safe-b)+5.25rem)] left-[calc(var(--safe-l)+1.25rem)] max-w-[min(36rem,calc(100vw-2.5rem))] text-[#DCEAF2] motion-safe:animate-rise motion-safe:[animation-delay:0.6s] sm:bottom-[calc(var(--safe-b)+2.5rem)] sm:left-[calc(var(--safe-l)+2.5rem)] lg:left-[calc(var(--safe-l)+3.5rem)]">
          <h2
            id="journey-title"
            className="font-serif text-3xl leading-[1.1] text-[#F5FAFF] sm:text-5xl lg:text-6xl"
          >
            {entry.name}
          </h2>
          <div aria-hidden className="mt-4 h-px w-16 bg-[#D8BC87]" />
          <Details entry={entry} />
        </div>
      </section>

      <nav
        aria-label="Journey"
        className="pointer-events-auto absolute right-[calc(var(--safe-r)+1rem)] bottom-[calc(var(--safe-b)+1.25rem)] flex items-center gap-0.5 rounded-full bg-[#0B3048]/70 px-1 backdrop-blur-md sm:right-[calc(var(--safe-r)+2.5rem)] sm:bottom-[calc(var(--safe-b)+2.25rem)]"
      >
        <button
          type="button"
          className={`${control} disabled:opacity-35`}
          disabled={!prev}
          onClick={() => prev && dispatch({ type: "SELECT", id: prev.id })}
          aria-label={prev ? `Previous: ${prev.name}` : "Previous"}
        >
          <span aria-hidden>◀</span>
        </button>
        <button type="button" className={control} onClick={toggle} aria-pressed={paused} aria-label="Pause">
          <span aria-hidden>{paused ? "▶" : "❚❚"}</span>
        </button>
        <button
          type="button"
          className={
            next ? control : `${control} w-auto gap-1.5 px-3 text-xs font-medium tracking-[0.18em] uppercase`
          }
          onClick={() =>
            dispatch(next ? { type: "SELECT", id: next.id } : { type: "NAVIGATE", target: "projects" })
          }
          aria-label={next ? `Next: ${next.name}` : "On to the projects"}
        >
          {next ? (
            <span aria-hidden>▶▶</span>
          ) : (
            <>
              Projects <span aria-hidden>→</span>
            </>
          )}
        </button>
      </nav>
    </div>
  );
}

/** The supporting line, then only confirmed facts, event details and the owner's own words. */
function Details({ entry }: { entry: JourneyEntry }) {
  const facts = [entry.role && ROLE[entry.role], entry.date, ...entry.facts].filter((f): f is string =>
    Boolean(f),
  );
  // Several events on one screen (the hackathons): every one by name, with its confirmed details when it has any.
  const events = entry.events.map((e) => ({
    name: e.name,
    details: [e.date, e.organiser, e.team, e.project].filter(Boolean).join(" · "),
  }));
  const linked = projects.filter((p) => (entry.projects as readonly string[]).includes(p.id));
  return (
    <>
      {entry.subtitle && (
        <p className="mt-4 text-sm font-medium tracking-[0.14em] text-[#F5FAFF] uppercase sm:text-base">
          {entry.subtitle}
        </p>
      )}
      {events.length > 0 && (
        <ul
          aria-label="Events"
          className="mt-4 flex max-w-[34rem] flex-wrap gap-x-5 gap-y-1.5 text-sm font-medium tracking-[0.12em] text-[#F5FAFF] uppercase sm:text-base"
        >
          {events.map((e) => (
            <li key={e.name} className="flex items-baseline gap-2">
              <span aria-hidden className="size-1.5 shrink-0 -translate-y-0.5 rounded-full bg-[#8BE0EC]" />
              <span>
                {e.name}
                {e.details && (
                  <span className="ml-1.5 text-xs tracking-normal text-[#DCEAF2]/85 normal-case">
                    · {e.details}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {facts.length > 0 && <p className="mt-2 text-sm text-[#DCEAF2]/90">{facts.join(" · ")}</p>}
      {entry.summary && (
        <p className="mt-3 max-w-[32rem] text-[0.82rem] leading-relaxed text-[#DCEAF2]/90 sm:text-[0.9rem]">
          {entry.summary}
        </p>
      )}
      {linked.length > 0 && (
        <p className="mt-2 text-sm">
          <span className="text-[#8BE0EC]">Projects: </span>
          {linked.map((p) => p.name).join(", ")}
        </p>
      )}
    </>
  );
}
