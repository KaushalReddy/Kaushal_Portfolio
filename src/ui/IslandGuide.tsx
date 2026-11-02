"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { districtOf, island } from "@/content/island";
import { projects } from "@/content/projects";
import { tech } from "@/content/tech";
import { islandOrbit, orbitInput } from "@/experience/islandOrbit";
import { useExp } from "@/experience/store";
import { useAnimationFrame } from "@/lib/useAnimationFrame";
import { archipelago } from "@/scene/ports/Archipelago";

// The project island's overlay (docs/PLAN.md Phase 6; owner, 2026-10-30), everything shown from content/projects.ts:
// - arriving: a quiet caption;
// - the island: a label over each district (a real button tracking it every frame; a list on phones);
// - a district: its project's name and summary, a label over each checkpoint;
// - a checkpoint: the feature that landmark stands for (verified, from the repository), the stack and links.
// Throughout: drag (one finger), wheel or pinch, arrow keys and +/− turn the camera all round; Reset view; Back.
// None of it ever moves the ship.

const byId = new Map<string, (typeof projects)[number]>(projects.map((p) => [p.id, p]));
const techName = new Map<string, string>(tech.map((t) => [t.id, t.name]));
const shadow = "[text-shadow:0_1px_2px_rgb(11_48_72/0.7),0_0_14px_rgb(11_48_72/0.5)]";
const kicker = "text-[0.7rem] font-semibold tracking-[0.3em] text-[#8BE0EC] uppercase";
const corner =
  "absolute top-[calc(var(--safe-t)+1.4rem)] left-[calc(var(--safe-l)+1.25rem)] sm:top-[calc(var(--safe-t)+2rem)] sm:left-[calc(var(--safe-l)+2.5rem)] lg:left-[calc(var(--safe-l)+3.5rem)]";
const action =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-xs font-semibold tracking-[0.18em] uppercase focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8BE0EC]";
const glass = `${action} bg-[#0B3048]/65 text-[#F5FAFF] backdrop-blur-md hover:bg-[#0B3048]/85`;
const solid = `${action} bg-[#F5FAFF] text-[#0B3048] hover:bg-white`;
const label =
  "pointer-events-auto absolute top-0 left-0 inline-flex min-h-11 -translate-x-1/2 -translate-y-full items-center gap-2 rounded-full bg-[#0B3048]/70 px-3.5 text-[0.7rem] font-semibold tracking-[0.2em] text-[#F5FAFF] uppercase backdrop-blur-md transition-colors hover:bg-[#0B3048]/90 focus-visible:outline-2 focus-visible:outline-[#8BE0EC] max-sm:px-2.5 max-sm:text-[0.6rem]";

/** A feature's name and description ("Name: description"; a plain sentence is the description alone). */
export function splitFeature(text: string) {
  const i = text.indexOf(": ");
  return i > 0 && i < 40
    ? { name: text.slice(0, i), description: text[i + 2].toUpperCase() + text.slice(i + 3) }
    : { name: null, description: text };
}

export function IslandGuide() {
  const state = useExp((s) => s.state);
  if (state.name === "docking")
    return (
      <div className="pointer-events-none fixed inset-0 z-10">
        <p className={`${corner} ${kicker} ${shadow} motion-safe:animate-rise`}>
          Sailing to the project island
        </p>
      </div>
    );
  if (state.name !== "island" && state.name !== "district" && state.name !== "checkpoint") return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-10">
      <OrbitInput />
      {state.name === "island" && <Overview />}
      {state.name === "district" && state.id === "harbour" && <HarbourView />}
      {state.name === "district" && state.id !== "harbour" && <DistrictView id={state.id} />}
      {state.name === "checkpoint" && <CheckpointView district={state.district} id={state.id} />}
      <Controls back={state.name !== "island"} />
    </div>
  );
}

/** Labels that follow points of the scene (projected by the island each frame); off-screen ones are hidden. */
function useTracked(spots: () => { x: number; y: number; front: boolean }[]) {
  const refs = useRef<(HTMLElement | null)[]>([]);
  useAnimationFrame(() => {
    spots().forEach((s, i) => {
      const el = refs.current[i];
      if (!el) return;
      // Kept on screen: a label never runs off an edge, however its landmark is framed.
      const half = el.offsetWidth / 2 + 8;
      const x = Math.min(innerWidth - half, Math.max(half, s.x));
      el.style.transform = `translate(${x}px, ${Math.max(el.offsetHeight + 60, s.y)}px) translate(-50%, -100%)`;
      el.style.visibility = s.front ? "visible" : "hidden";
    });
  }, true);
  return refs;
}

function Overview() {
  const dispatch = useExp((s) => s.dispatch);
  const refs = useTracked(() => [...archipelago.districts, archipelago.harbour]);
  return (
    <>
      <section className={`${corner} ${shadow} text-[#DCEAF2] motion-safe:animate-rise`}>
        <p className={kicker}>Projects</p>
        <h2 className="mt-1 font-serif text-3xl text-[#F5FAFF] sm:text-4xl">The project island</h2>
        <p className="mt-2 max-w-[22rem] text-[0.82rem] leading-relaxed">
          Four projects, four districts. Choose one, or drag to look all round the island.
        </p>
      </section>
      <nav aria-label="Districts">
        {[...island.districts, null].map((d, i) => (
          <button
            key={d?.project ?? "harbour"}
            ref={(el) => void (refs.current[i] = el)}
            type="button"
            className={`${label} max-sm:hidden`}
            style={{ transform: "translate(-200vw, 0)" }}
            onClick={() => dispatch({ type: "SELECT", id: d?.project ?? "harbour" })}
          >
            <span aria-hidden className={`size-1.5 rounded-full ${d ? "bg-[#8BE0EC]" : "bg-[#D8BC87]"}`} />
            {d ? byId.get(d.project)?.name : "The harbour"}
            {d && (
              <span className="font-normal tracking-[0.12em] text-[#DCEAF2]/80 normal-case max-lg:hidden">
                · {d.label}
              </span>
            )}
          </button>
        ))}
        {/* Phones: the four districts as a list (labels over the island would overlap). */}
        <div className="pointer-events-auto absolute inset-x-4 bottom-[calc(var(--safe-b)+5rem)] grid grid-cols-2 gap-2 sm:hidden">
          {island.districts.map((d) => (
            <button
              key={d.project}
              type="button"
              className={glass}
              onClick={() => dispatch({ type: "SELECT", id: d.project })}
            >
              {byId.get(d.project)?.name}
            </button>
          ))}
          <button
            type="button"
            className={`${glass} col-span-2`}
            onClick={() => dispatch({ type: "SELECT", id: "harbour" })}
          >
            The harbour
          </button>
        </div>
      </nav>
    </>
  );
}

/** The harbour, looked round: where she lies, and the waterfront (no checkpoints: it is not a project). */
function HarbourView() {
  return (
    <section
      className={`${corner} ${shadow} max-w-[min(28rem,calc(100vw-2.5rem))] text-[#DCEAF2] motion-safe:animate-rise`}
    >
      <p className={kicker}>Where she lies</p>
      <h2 className="mt-1 font-serif text-3xl text-[#F5FAFF] sm:text-4xl">The harbour</h2>
      <p className="mt-2 text-[0.82rem] leading-relaxed max-sm:hidden">
        Drag to look all round the quay, the piers and her berth.
      </p>
    </section>
  );
}

function DistrictView({ id }: { id: string }) {
  const dispatch = useExp((s) => s.dispatch);
  const d = districtOf(id)!;
  const di = island.districts.indexOf(d);
  const project = byId.get(id);
  const refs = useTracked(() => archipelago.checkpoints[di]);
  return (
    <>
      <section
        className={`${corner} ${shadow} max-w-[min(28rem,calc(100vw-2.5rem))] text-[#DCEAF2] motion-safe:animate-rise`}
      >
        <p className={kicker}>{d.label}</p>
        <h2 className="mt-1 font-serif text-3xl text-[#F5FAFF] sm:text-4xl">{project?.name}</h2>
        {project?.summary && (
          <p className="mt-2 text-[0.82rem] leading-relaxed max-sm:hidden">{project.summary}</p>
        )}
      </section>
      <nav aria-label={`${project?.name} landmarks`}>
        {d.checkpoints.map((cp, i) => (
          <button
            key={cp.id}
            ref={(el) => void (refs.current[i] = el)}
            type="button"
            className={`${label} max-sm:hidden`}
            style={{ transform: "translate(-200vw, 0)" }}
            onClick={() => dispatch({ type: "SELECT", id: cp.id })}
          >
            <span aria-hidden className="size-1.5 rounded-full bg-[#D8BC87]" />
            {cp.name}
          </button>
        ))}
        {/* Phones: the landmarks as a list (labels over the district would crowd the screen). */}
        <div className="pointer-events-auto absolute inset-x-4 bottom-[calc(var(--safe-b)+5rem)] grid grid-cols-2 gap-2 sm:hidden">
          {d.checkpoints.map((cp) => (
            <button
              key={cp.id}
              type="button"
              className={glass}
              onClick={() => dispatch({ type: "SELECT", id: cp.id })}
            >
              {cp.name}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}

function CheckpointView({ district, id }: { district: string; id: string }) {
  const dispatch = useExp((s) => s.dispatch);
  const d = districtOf(district)!;
  const cp = d.checkpoints.find((c) => c.id === id)!;
  const project = byId.get(district);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), [id]);
  if (!project) return null;
  const text = project.implemented[cp.feature] as string | undefined;
  const feature = text ? splitFeature(text) : null;
  const stack = project.stack.map((t) => techName.get(t)).filter(Boolean);
  const i = d.checkpoints.indexOf(cp);
  const next = d.checkpoints[(i + 1) % d.checkpoints.length];
  return (
    <>
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[50%] bg-linear-to-t from-[#0B3048]/60 to-transparent"
      />
      <section
        key={id}
        aria-labelledby="checkpoint-title"
        data-own-scroll
        className={`pointer-events-auto absolute bottom-[calc(var(--safe-b)+5.5rem)] left-[calc(var(--safe-l)+1.25rem)] max-h-[60vh] max-w-[min(34rem,calc(100vw-2.5rem))] overflow-y-auto text-[#DCEAF2] motion-safe:animate-rise motion-safe:[animation-delay:1.6s] motion-safe:[animation-fill-mode:both] sm:left-[calc(var(--safe-l)+2.5rem)] lg:left-[calc(var(--safe-l)+3.5rem)] ${shadow}`}
      >
        <p className={kicker}>
          {project.name} · {cp.name}
        </p>
        <h2
          ref={heading}
          id="checkpoint-title"
          tabIndex={-1}
          className="mt-2 font-serif text-3xl leading-[1.1] text-[#F5FAFF] outline-none sm:text-4xl"
        >
          {feature?.name ?? cp.name}
        </h2>
        <div aria-hidden className="mt-3 h-px w-16 bg-[#D8BC87]" />
        {feature && (
          <p className="mt-3 text-[0.9rem] leading-relaxed sm:text-[0.95rem]">{feature.description}</p>
        )}
        {stack.length > 0 && (
          <p className="mt-3 text-[0.8rem] tracking-[0.04em] text-[#DCEAF2]/90">
            <span className="text-[#8BE0EC]">Stack · </span>
            {stack.join(" · ")}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <a href={project.repo} target="_blank" rel="noreferrer" className={solid}>
            Repository <span aria-hidden>↗</span>
          </a>
          {project.live && (
            <a href={project.live} target="_blank" rel="noreferrer" className={glass}>
              Live <span aria-hidden>↗</span>
            </a>
          )}
          <button type="button" className={glass} onClick={() => dispatch({ type: "SELECT", id: next.id })}>
            {next.name} <span aria-hidden>→</span>
          </button>
        </div>
      </section>
    </>
  );
}

function Controls({ back }: { back: boolean }) {
  const dispatch = useExp((s) => s.dispatch);
  return (
    <div
      className="pointer-events-auto absolute inset-x-0 bottom-[calc(var(--safe-b)+1.25rem)] flex flex-wrap items-center justify-center gap-2 px-4 sm:bottom-[calc(var(--safe-b)+2rem)]"
      data-explore-ui
    >
      {back && (
        <button type="button" className={glass} onClick={() => dispatch({ type: "CLOSE" })}>
          <span aria-hidden>←</span> Back
        </button>
      )}
      <button type="button" className={glass} onClick={() => (orbitInput.reset = true)}>
        Reset view
      </button>
      {!back && (
        <button
          type="button"
          className={glass}
          onClick={() => (orbitInput.view = islandOrbit.focus?.alt?.view ?? null)}
        >
          Top view
        </button>
      )}
      <p className={`${kicker} ${shadow} tracking-[0.18em] normal-case max-md:hidden`}>
        Drag to look all round · scroll to zoom · arrow keys and +/−
      </p>
    </div>
  );
}

/** Drag (mouse, one finger), wheel, pinch and keys drive the island orbit (experience/islandOrbit.ts). */
function OrbitInput() {
  const dispatch = useExp((s) => s.dispatch);
  useEffect(() => {
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    // The visitor takes the camera: a checkpoint's slow drift stops.
    const take = () => gsap.killTweensOf(islandOrbit.target);
    const onUi = (e: Event) =>
      e.target instanceof Element && e.target.closest("[data-explore-ui], [data-own-scroll], nav, button, a");
    const down = (e: PointerEvent) => {
      if (onUi(e)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const move = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      take();
      if (pointers.size === 1) {
        orbitInput.az -= (e.clientX - p.x) * 0.006;
        orbitInput.el += (e.clientY - p.y) * 0.004;
      }
      p.x = e.clientX;
      p.y = e.clientY;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0 && d > 0) orbitInput.zoom *= pinch / d;
        pinch = d;
      }
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinch = 0;
    };
    const wheel = (e: WheelEvent) => {
      if (onUi(e)) return;
      take();
      orbitInput.zoom *= Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0025);
    };
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, [popover]")) return;
      const k = e.key;
      if (k === "ArrowLeft") orbitInput.az += 0.12;
      else if (k === "ArrowRight") orbitInput.az -= 0.12;
      else if (k === "ArrowUp") orbitInput.el += 0.08;
      else if (k === "ArrowDown") orbitInput.el -= 0.08;
      else if (k === "+" || k === "=") orbitInput.zoom *= 0.85;
      else if (k === "-" || k === "_") orbitInput.zoom *= 1.18;
      else if (k === "r" || k === "R") orbitInput.reset = true;
      else if (k === "Escape") dispatch({ type: "CLOSE" });
      else return;
      take();
      e.preventDefault();
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
    };
  }, [dispatch]);
  return null;
}
