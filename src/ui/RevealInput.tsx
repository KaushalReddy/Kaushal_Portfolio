"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { Observer } from "gsap/Observer";
import { commitReveal, scrubReveal, unfurlSail } from "@/experience/director";
import { REVEAL_INPUT, createRevealInput } from "@/experience/reveal";
import { revealUi } from "@/experience/sequences/sailReveal";
import { useExp } from "@/experience/store";
import { reducedMotion } from "@/lib/motion";
import { useAnimationFrame } from "@/lib/useAnimationFrame";
import { spin } from "@/scene/controls";
import { screenBox } from "@/scene/bleed";

gsap.registerPlugin(Observer);

/** The intro's staggered CSS reveal (ui/IntroPanel) is done by then; scrolling counts only after it. */
const INTRO_SETTLE_MS = 1500;
const KEYS = new Set(["ArrowDown", "PageDown", " "]);
const SCROLLING = new Set(["intro", "sailReveal"]);
/** States whose reduced-motion variant is a cut under the veil (sailReveal, travel, the projects reveal). */
const VEILED = new Set(["sailReveal", "travelling", "docking", "island", "district", "checkpoint"]);

/**
 * Scroll, swipe and keys for the sail reveal (docs/PLAN.md "Scroll interaction"). GSAP Observer listens only at the
 * helm and during the reveal (the page itself never scrolls, so ScrollTrigger does not apply); experience/reveal.ts
 * turns its deltas into the target the director eases towards. Also draws the reduced-motion veil.
 */
export function RevealInput() {
  const name = useExp((s) => s.state.name);
  const veil = useRef<HTMLDivElement>(null);
  const mist = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const input = createRevealInput();
    let idle: ReturnType<typeof setTimeout> | undefined;
    /** The current touch began on the wheel: it turns the wheel and never moves the reveal. */
    let onWheel = false;
    const at = (e: Event) => {
      const t = (e as TouchEvent).changedTouches?.[0] ?? (e as PointerEvent);
      return [t.clientX, t.clientY] as const;
    };
    const observer = Observer.create({
      target: window,
      type: "wheel,touch",
      preventDefault: true,
      // Panels and menus keep their own scrolling and taps; a drag that grabbed the wheel (scene/Interaction, whose
      // pointerdown runs first) turns it and never moves the reveal.
      ignoreCheck: (e) =>
        onWheel || spin.dragging || !!(e.target as Element | null)?.closest?.("[data-reveal-ignore]"),
      onPress: (self) => {
        onWheel = !!self.event && spin.hits(...at(self.event));
      },
      onRelease: () => {
        onWheel = false;
      },
      onChangeY: (self) => {
        const kind = self.event.type === "wheel" ? "wheel" : "touch";
        // A mostly sideways drag looks around; only an upward or downward swipe drives the reveal.
        if (kind === "touch" && Math.abs(self.deltaX) > Math.abs(self.deltaY)) return;
        // Wheel down or a swipe up moves the reveal on.
        const target = input.input(
          kind === "wheel" ? self.deltaY : -self.deltaY,
          kind,
          innerHeight,
          performance.now(),
        );
        if (target === null) return;
        if (useExp.getState().state.name === "intro") useExp.getState().dispatch({ type: "REVEAL_START" });
        scrubReveal(target);
        clearTimeout(idle);
        idle = setTimeout(
          () => input.shouldCommit(performance.now()) && commitReveal(),
          REVEAL_INPUT.commitIdleMs,
        );
      },
    });
    observer.disable();

    const onKey = (e: KeyboardEvent) => {
      if (!SCROLLING.has(useExp.getState().state.name) || !KEYS.has(e.key)) return;
      // Buttons and links handle Space themselves.
      if ((e.target as Element | null)?.closest?.("a, button, input, textarea, select, [data-reveal-ignore]"))
        return;
      e.preventDefault();
      input.commit();
      unfurlSail();
    };
    addEventListener("keydown", onKey);

    const root = document.documentElement;
    const apply = (state: string, prev?: string) => {
      const on = SCROLLING.has(state);
      // No pull-to-refresh or bounce while a swipe drives the reveal.
      root.style.overscrollBehavior = on ? "none" : "";
      if (state === "intro" && prev !== "intro") input.enable(performance.now() + INTRO_SETTLE_MS);
      if (!on) input.disable();
      if (on && !reducedMotion()) observer.enable();
      else observer.disable();
    };
    apply(useExp.getState().state.name);
    const unsubscribe = useExp.subscribe((s, p) => {
      if (s.state.name !== p.state.name) apply(s.state.name, p.state.name);
    });
    return () => {
      unsubscribe();
      clearTimeout(idle);
      removeEventListener("keydown", onKey);
      observer.kill();
      root.style.overscrollBehavior = "";
    };
  }, []);

  // Reduced motion: the reveal is a cut under this veil (sequences/sailReveal.ts sailRevealCut).
  useAnimationFrame(() => {
    if (veil.current) veil.current.style.opacity = String(revealUi.veil);
    if (mist.current) mist.current.style.opacity = String(revealUi.mist);
  }, VEILED.has(name));
  return VEILED.has(name) ? (
    <>
      <div
        ref={veil}
        aria-hidden
        style={screenBox}
        className="pointer-events-none z-20 bg-[#0B3048] opacity-0"
      />
      {/* The arrival's sea mist (sequences/voyage.ts): pale haze, brightest towards the horizon, not a coloured cut. */}
      <div
        ref={mist}
        aria-hidden
        style={screenBox}
        className="pointer-events-none z-20 bg-linear-to-b from-[#E4EEF2] via-[#D6E5EC] to-[#BFD3DD] opacity-0"
      />
    </>
  ) : null;
}
