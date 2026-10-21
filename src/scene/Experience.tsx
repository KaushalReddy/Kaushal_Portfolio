"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useGLTF } from "@react-three/drei";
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
import { Environment } from "./environment/Environment";
import { Ocean } from "./ocean/Ocean";
import { DevOverlay, Governor, WarmUp } from "./Performance";
import { COMPASS_URL, HELM_URL } from "./ship/Helm";
import { SHIP_URL, Ship } from "./ship/Ship";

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
    // ?test=fast runs every timeline 50× faster for end-to-end tests.
    if (new URLSearchParams(location.search).get("test") === "fast") gsap.globalTimeline.timeScale(50);
    return watchTabVisibility();
  }, []);

  // A failed load stays cached by the loader; drop it so Retry fetches again.
  useEffect(() => {
    if (name === "error") for (const url of [SHIP_URL, HELM_URL, COMPASS_URL]) useGLTF.clear(url);
    if (name === "error") setWarm(false); // eslint-disable-line react-hooks/set-state-in-effect -- reset for Retry
  }, [name]);

  if (name === "fallback") return <Fallback />;

  return (
    <>
      {name === "error" ? (
        <ErrorScreen />
      ) : (
        <div className="fixed inset-0">
          <CanvasBoundary>
            <Canvas
              dpr={profile.dpr}
              frameloop={paused ? "never" : "always"}
              shadows={profile.shadows}
              camera={{ near: 0.5, far: 50000, position: ARRIVAL_CAMERA.position.toArray() }}
            >
              <Governor />
              <Suspense fallback={null}>
                <Environment />
                <Ocean />
                <Ship wheelRef={wheel} />
                <CameraRig />
                <WarmUp onReady={onWarm} />
                {warm && <Director wheel={wheel} />}
              </Suspense>
            </Canvas>
          </CanvasBoundary>
        </div>
      )}
      <Nav />
      <Controls />
      {process.env.NODE_ENV !== "production" && <DevOverlay />}
    </>
  );
}
