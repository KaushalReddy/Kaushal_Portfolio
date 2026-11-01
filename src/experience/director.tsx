"use client";

import { journey } from "@/content/journey";
import { useEffect, type RefObject } from "react";
import gsap from "gsap";
import type { Object3D } from "three";
import { audio, type Cue } from "@/audio/audio";
import type { ExpState } from "./machine";
import { useExp } from "./store";
import { orbit, resetControls } from "@/scene/controls";
import { reducedMotion } from "@/lib/motion";
import { enteringHelm, resetToArrival } from "./sequences/enteringHelm";
import { resetVoyage } from "./route";
import { resetReveal, revealEndPose, sailReveal, sailRevealCut } from "./sequences/sailReveal";
import { journeyShot, journeyShotStill, reel, SHOT_SECONDS } from "./sequences/journey";
import { arrive, arriveCut } from "./sequences/voyage";
import { focusOf, toCheckpoint, toDistrict, toFocusCut, toIsland } from "./sequences/explore";
import { AERIAL_FOV } from "./archipelago";
import { endOrbit } from "./islandOrbit";
import { setSail, setSailCut } from "./sequences/setSail";
import { travel, travelCut } from "./sequences/travel";
import { resetFollow } from "@/scene/CameraRig";

type Run = { id: number; seq: ExpState["name"]; tl: gsap.core.Timeline; done: boolean };

let runCount = 0;
let active: Run | undefined;

/** Dispatches SEQ_DONE at most once per run, and never for a run that is no longer current. */
function finish(run: Run) {
  if (run !== active || run.done) return;
  run.done = true;
  useExp.getState().dispatch({ type: "SEQ_DONE", seq: run.seq, runId: run.id });
}

function cancel() {
  if (!active) return;
  gsap.killTweensOf(active.tl); // a reveal scrub in flight
  active.tl.kill();
  // Interrupted (RESTART, NAVIGATE, unmount): silence its one-shots. A finished run's tail is left to ring out.
  if (!active.done) audio.stopAll();
  active = undefined;
}

/** Jumps the running cinematic to its end without firing its sound cues, then reports completion once. */
export function skipSequence() {
  const run = active;
  if (!run || run.done) return;
  gsap.killTweensOf(run.tl); // a reveal scrub must not pull it back
  run.tl.progress(1, true);
  // progress(1, true) also suppresses onUpdate; replay those so tween-driven state (the camera rig) lands on its end values.
  for (const t of run.tl.getChildren(true, true, false)) t.eventCallback("onUpdate")?.call(t);
  finish(run);
}

function start(seq: ExpState["name"], make: (play: (cue: Cue) => void) => gsap.core.Timeline) {
  const id = ++runCount;
  // Cues check their run is still current, so a killed or replaced run can never sound.
  const play = (cue: Cue) => {
    if (active?.id === id && !active.done) audio.play(cue);
  };
  const run: Run = { id, seq, tl: make(play), done: false };
  active = run;
  run.tl.eventCallback("onComplete", () => finish(run));
}

const REVEAL_SCRUB = { duration: 0.6, ease: "power2.out" };

/**
 * Scroll input (ui/RevealInput): ease the paused reveal towards `progress` (0 … 1). Reversible until committed;
 * reaching the end completes it.
 */
export function scrubReveal(progress: number) {
  const run = active;
  if (!run || run.seq !== "sailReveal" || run.done || !run.tl.paused()) return;
  gsap.to(run.tl, {
    progress,
    ...REVEAL_SCRUB,
    overwrite: true,
    onComplete: () => progress >= 1 && finish(run),
  });
}

/** Plays the reveal from wherever it is to the end at normal speed (commit, the Unfurl cue, keys). Idempotent. */
export function commitReveal() {
  const run = active;
  if (!run || run.seq !== "sailReveal" || run.done) return;
  gsap.killTweensOf(run.tl);
  run.tl.play();
}

/** The Unfurl cue and keys: start the reveal if still at the helm, and play it to the end. */
export function unfurlSail() {
  const { state, dispatch } = useExp.getState();
  if (state.name === "intro") dispatch({ type: "REVEAL_START" }); // the run starts synchronously (subscription)
  commitReveal();
}

/** The journey's film moves on to the next achievement (none after the last: she coasts to a stop on its shot). */
function advanceJourney() {
  const { state, dispatch } = useExp.getState();
  if (state.name !== "voyage") return;
  const next = journey[journey.findIndex((e) => e.id === state.milestone) + 1];
  if (next) dispatch({ type: "SELECT", id: next.id });
}

/** Pause / play the journey's film (ui/JourneyReel). Playing again after a finished shot moves straight on. */
export function setJourneyPaused(paused: boolean) {
  reel.paused = paused;
  const run = active;
  if (!paused && run?.seq === "voyage" && (run.done || run.tl.time() >= SHOT_SECONDS)) advanceJourney();
}

/** The only bridge between experience state and GSAP. Returns the cleanup; exported for tests. */
export function startDirector(getWheel: () => Object3D | null) {
  const onEnter = (state: ExpState, prev: ExpState) => {
    const w = getWheel();
    if (!w) return;
    cancel();
    if (state.name === "arrival") {
      resetToArrival(w);
      resetReveal();
      resetControls();
      resetVoyage(); // the ship back where it lay at arrival (Ship.tsx sees the jump as a cut: no streaking wake)
      resetFollow();
    }
    // The glide starts from wherever the visitor has orbited to.
    if (state.name === "enteringHelm") start("enteringHelm", (play) => enteringHelm(w, play, orbit.take()));
    // Scrubbed by scrolling (paused until committed); with reduced motion, a short veiled cut that plays at once.
    if (state.name === "sailReveal")
      start("sailReveal", (play) => (reducedMotion() ? sailRevealCut(play) : sailReveal(play)));
    // Set Sail: the wind catches the sail and the ship gathers way along the route (with reduced motion, a veiled cut).
    if (state.name === "departing")
      start("departing", (play) => (reducedMotion() ? setSailCut(play) : setSail(play)));
    if (state.name === "travelling") {
      // Leaving the helm or a half-done reveal by the nav: the sail is set before going on (the constellation shows
      // only at the skills station).
      if (prev.name === "intro" || prev.name === "sailReveal") revealEndPose({ camera: false, icons: false });
      // From wherever the ship is, even mid-passage (a new destination replaces the old one without a stop).
      const target = state.target;
      start("travelling", () => (reducedMotion() ? travelCut(target) : travel(target)));
    }
    // The journey's film: one shot per achievement (with reduced motion, still and stepped by hand).
    if (state.name === "voyage" && state.milestone) {
      const index = journey.findIndex((e) => e.id === state.milestone);
      const last = index === journey.length - 1;
      start("voyage", () =>
        reducedMotion() ? journeyShotStill(index) : journeyShot(index, advanceJourney, last),
      );
    }
    // On to the projects (owner, 2026-10-30): her one voyage to the island's harbour (or, once she lies there, the
    // camera alone), then the island, its districts and checkpoints: camera moves only, she never moves again.
    if (state.name === "docking") start("docking", () => (reducedMotion() ? arriveCut() : arrive()));
    if (state.name === "island" || state.name === "district" || state.name === "checkpoint") {
      const s = state;
      start(s.name, () => {
        if (reducedMotion()) return toFocusCut(focusOf(s), s.name === "island" ? AERIAL_FOV : 45);
        if (s.name === "district") return toDistrict(s.id);
        if (s.name === "checkpoint") return toCheckpoint(s.district, s.id);
        return toIsland();
      });
    } else endOrbit();
    // Later: the contact scene.
  };
  // Any new state object ends the current run (RESTART, NAVIGATE retargets, SEQ_DONE) before the next one starts.
  const unsubscribe = useExp.subscribe((s, prev) => {
    if (s.state !== prev.state) onEnter(s.state, prev.state);
  });
  // Mounted inside the scene's Suspense boundary, so this runs only once every asset has loaded.
  useExp.getState().dispatch({ type: "LOADED" });
  return () => {
    unsubscribe();
    cancel();
  };
}

export function Director({ wheel }: { wheel: RefObject<Object3D | null> }) {
  useEffect(() => startDirector(() => wheel.current), [wheel]);
  return null;
}
