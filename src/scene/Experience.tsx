"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useGLTF, useProgress } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import gsap from "gsap";
import type { Group } from "three";
import { audio } from "@/audio/audio";
import { Director } from "@/experience/director";
import { ARRIVAL_CAMERA } from "@/experience/sequences/enteringHelm";
import { profileOf, useExp } from "@/experience/store";
import { watchTabVisibility } from "@/experience/visibility";
import { hasWebGL2 } from "@/lib/webgl";
import { Controls } from "@/ui/Controls";
import { ErrorScreen } from "@/ui/ErrorScreen";
import { Fallback } from "@/ui/Fallback";
import { Nav } from "@/ui/Nav";
import { CameraRig } from "./CameraRig";
import { CanvasBoundary } from "./CanvasBoundary";
import { Birds } from "./environment/Birds";
import { Environment } from "./environment/Environment";
import { Ocean } from "./ocean/Ocean";
import { Interaction } from "./Interaction";
import { DevOverlay, Governor, WarmUp } from "./Performance";
import { COMPASS_URL, HELM_URL, LANTERN_URL } from "./ship/Helm";
import { SHIP_URL, Ship } from "./ship/Ship";

/** Feeds three's loading-manager progress (models, textures, sky) to the loading screen. */
function LoadReporter() {
  const progress = useProgress((s) => s.progress);
  useEffect(() => useExp.getState().setLoadProgress(progress), [progress]);
  return null;
}

// A constant: R3F rebuilds the default camera whenever this prop changes, and an inline object changes every render.
const CAMERA = { near: 0.5, far: 50000, position: ARRIVAL_CAMERA.position.toArray() };

export default function Experience() {
  const wheel = useRef<Group>(null);
  const name = useExp((s) => s.state.name);
  const profile = useExp((s) => profileOf(s));
  // Arrival waits for shader warm-up (WarmUp), so the governor never sees compile hitches.
  const [warm, setWarm] = useState(false);
  const onWarm = useCallback(() => setWarm(true), []);
  const paused = useExp((s) => s.paused);

  useEffect(() => {
    if (!hasWebGL2()) return useExp.getState().dispatch({ type: "NO_WEBGL" });
    audio.load();
    audio.startAmbience(); // sea and gulls from the start (audible from the first interaction: browser autoplay rules)
    // ?test=fast runs every timeline 50× faster for end-to-end tests.
    if (new URLSearchParams(location.search).get("test") === "fast") gsap.globalTimeline.timeScale(50);
    return watchTabVisibility();
  }, []);

  // A failed load stays cached by the loader; drop it so Retry fetches again.
  useEffect(() => {
    if (name === "error")
      for (const url of [SHIP_URL, HELM_URL, COMPASS_URL, LANTERN_URL]) useGLTF.clear(url);
    if (name === "error") setWarm(false); // eslint-disable-line react-hooks/set-state-in-effect -- reset for Retry
  }, [name]);

  if (name === "fallback") return <Fallback />;

  return (
    <>
      <LoadReporter />
      {name === "error" ? (
        <ErrorScreen />
      ) : (
        // At the helm: mild contrast and a subtle vignette (CSS: no GPU post pass; see the Phase 1 report on AO cost).
        <div
          className={`fixed inset-0 transition-[filter] duration-1000 ${name === "intro" ? "contrast-[1.06] saturate-[1.04]" : ""}`}
        >
          <CanvasBoundary>
            <Canvas
              dpr={profile.dpr}
              frameloop={paused ? "never" : "always"}
              shadows={profile.shadows}
              camera={CAMERA}
            >
              <Governor />
              <Suspense fallback={null}>
                <Environment />
                <Birds />
                <Ocean />
                <Ship wheelRef={wheel} />
                <Interaction wheel={wheel} />
                <CameraRig />
                <WarmUp onReady={onWarm} />
                {warm && <Director wheel={wheel} />}
              </Suspense>
            </Canvas>
          </CanvasBoundary>
        </div>
      )}
      <div
        aria-hidden
        className={`pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(20,12,4,0.32)_100%)] transition-opacity duration-1000 ${name === "intro" ? "opacity-100" : "opacity-0"}`}
      />
      <Nav />
      <Controls />
      {process.env.NODE_ENV !== "production" && <DevOverlay />}
    </>
  );
}
