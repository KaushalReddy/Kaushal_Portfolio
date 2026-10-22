"use client";

import { useEffect, type RefObject } from "react";
import gsap from "gsap";
import type { Object3D } from "three";
import { audio, type Cue } from "@/audio/audio";
import type { ExpState } from "./machine";
import { useExp } from "./store";
import { orbit, resetControls } from "@/scene/controls";
import { enteringHelm, resetToArrival } from "./sequences/enteringHelm";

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
  active.tl.kill();
  // Interrupted (RESTART, NAVIGATE, unmount): silence its one-shots. A finished run's tail is left to ring out.
  if (!active.done) audio.stopAll();
  active = undefined;
}

/** Jumps the running cinematic to its end without firing its sound cues, then reports completion once. */
export function skipSequence() {
  const run = active;
  if (!run || run.done) return;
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

/** The only bridge between experience state and GSAP. Returns the cleanup; exported for tests. */
export function startDirector(getWheel: () => Object3D | null) {
  const onEnter = (state: ExpState) => {
    const w = getWheel();
    if (!w) return;
    cancel();
    if (state.name === "arrival") {
      resetToArrival(w);
      resetControls();
    }
    // The glide starts from wherever the visitor has orbited to.
    if (state.name === "enteringHelm") start("enteringHelm", (play) => enteringHelm(w, play, orbit.take()));
    // shortcut: nav stub completes on the next tick with no camera move; Phase 4 replaces it with route travel.
    if (state.name === "travelling") start("travelling", () => gsap.timeline());
    // Later phases: sailReveal, setSail, dock, contact.
  };
  // Any new state object ends the current run (RESTART, NAVIGATE retargets, SEQ_DONE) before the next one starts.
  const unsubscribe = useExp.subscribe((s, prev) => {
    if (s.state !== prev.state) onEnter(s.state);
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
