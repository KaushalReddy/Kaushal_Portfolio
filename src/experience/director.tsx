"use client";

import { useEffect, type RefObject } from "react";
import type { Object3D } from "three";
import { useExp } from "./store";
import { helmToMast, resetToArrival } from "./sequences/helmToMast";

let active: gsap.core.Timeline | undefined;

/** Completes the running cinematic instantly; its onComplete dispatches SEQ_DONE. */
export function skipSequence() {
  active?.progress(1);
}

/** The only bridge between experience state and GSAP: starts a sequence on state entry, reports completion. */
export function Director({ wheel }: { wheel: RefObject<Object3D | null> }) {
  useEffect(() => {
    const onEnter = (name: string) => {
      const w = wheel.current;
      if (!w) return;
      active?.kill();
      active = undefined;
      if (name === "arrival") resetToArrival(w);
      if (name === "helm") active = helmToMast(w);
      // Later phases: sailReveal, setSail, travel, dock, contact.
      active?.eventCallback("onComplete", () => useExp.getState().dispatch({ type: "SEQ_DONE" }));
    };
    const unsubscribe = useExp.subscribe((s, prev) => {
      if (s.state.name !== prev.state.name) onEnter(s.state.name);
    });
    // Mounted inside the scene's Suspense boundary, so this runs only once every asset has loaded.
    useExp.getState().dispatch({ type: "LOADED" });
    return () => {
      unsubscribe();
      active?.kill();
      active = undefined;
    };
  }, [wheel]);
  return null;
}
