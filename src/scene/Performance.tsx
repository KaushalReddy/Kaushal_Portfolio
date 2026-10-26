"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  HIGH,
  QualityGovernor,
  STEP_NAMES,
  pinnedStep,
  rememberStep,
  rememberedStep,
} from "@/experience/quality";
import { useExp } from "@/experience/store";
import { oceanStatus, oceanWarmupScene } from "./ocean/Ocean";
import { bleed } from "./bleed";

/** Last measured frame rate (written once a second by the governor; read by the dev overlay). */
export const perfStats = { fps: 0 };

/**
 * Compiles every shader before arrival (the scene, both ocean models and their fade copies; the FFT passes compile
 * when the simulation is created), so the first seconds on screen have no compile hitches to misread as a slow GPU.
 */
export function WarmUp({ onReady }: { onReady: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await gl.compileAsync(scene, camera);
        await gl.compileAsync(oceanWarmupScene(), camera, scene);
      } catch {
        // compileAsync is an optimisation: anything it misses compiles on first use
      }
      if (!cancelled) onReady();
    })();
    return () => {
      cancelled = true;
    };
  }, [gl, scene, camera, onReady]);
  return null;
}

/** States that play a cinematic: the governor changes nothing during them (and shortly after). */
const CINEMATIC = new Set([
  "enteringHelm",
  "travelling",
  "sailReveal",
  "departing",
  "docking",
  "contactApproach",
]);
/** A sustained drop this long while the camera is still eventually switches the ocean model anyway (cross-faded). */
const MAX_HOLD_SECONDS = 20;

/** Samples the frame rate once a second and walks the quality ladder (quality.ts). Off when a step is pinned. */
export function Governor() {
  const governor = useRef<QualityGovernor | null>(null);
  const window = useRef({ frames: 0, start: 0, last: 0, lowSince: -1 });

  useFrame(() => {
    const now = performance.now() / 1000;
    const store = useExp.getState();
    const w = window.current;
    if (store.state.name === "loading") return;
    if (!governor.current) {
      governor.current = new QualityGovernor(store.step, now, rememberedStep() ?? HIGH);
      Object.assign(w, { frames: 0, start: now, last: now });
    }
    const g = governor.current;
    // A long gap (hidden tab, debugger, background throttling) is not the GPU being slow: restart the window.
    if (now - w.last > 0.5) {
      g.settle(now);
      Object.assign(w, { frames: 0, start: now });
    }
    w.last = now;
    w.frames++;
    if (now - w.start < 1) return;
    const fps = w.frames / (now - w.start);
    perfStats.fps = fps;
    Object.assign(w, { frames: 0, start: now });
    w.lowSince = fps < 45 ? (w.lowSince < 0 ? now : w.lowSince) : -1;
    // The ocean model switches only after a sustained drop; never hold forever.
    const hold = w.lowSince < 0 || now - w.lowSince < MAX_HOLD_SECONDS;
    g.step = store.step; // a pinned/externally set step stays authoritative
    if (pinnedStep() !== null) return; // measured for the overlay, but a pinned step never changes
    const next = g.sample(fps, now, hold, CINEMATIC.has(store.state.name));
    if (next !== store.step) {
      store.setStep(next);
      rememberStep(next);
    }
  });
  return null;
}

/** Development only (Experience renders it outside production): quality step (not the experience state), ocean, fps. */
export function DevOverlay() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = setInterval(() => {
      const step = useExp.getState().step;
      if (el.current)
        el.current.textContent = `quality ${step} · ${STEP_NAMES[step]} · ocean ${oceanStatus.model} · ${perfStats.fps.toFixed(0)} fps${pinnedStep() !== null ? " · pinned" : ""}${bleed.top ? ` · scroll ${Math.round(scrollY)}/${bleed.top}` : ""}`;
    }, 500);
    return () => clearInterval(id);
  }, []);
  return (
    <div
      ref={el}
      aria-hidden
      className="pointer-events-none fixed top-[calc(var(--safe-t)+0.5rem)] left-[calc(var(--safe-l)+0.5rem)] z-30 max-w-[calc(100vw-8.5rem)] rounded bg-black/60 px-2 py-1 font-mono text-[11px] text-white"
    />
  );
}
