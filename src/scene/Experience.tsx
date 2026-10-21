"use client";

import { Suspense, useEffect, useRef } from "react";
import { PerformanceMonitor, useGLTF } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import gsap from "gsap";
import type { Group } from "three";
import { audio } from "@/audio/audio";
import { Director } from "@/experience/director";
import { PROFILES, pinnedQuality } from "@/experience/quality";
import { ARRIVAL_CAMERA } from "@/experience/sequences/enteringHelm";
import { useExp } from "@/experience/store";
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
import { COMPASS_URL, HELM_URL } from "./ship/Helm";
import { SHIP_URL, Ship } from "./ship/Ship";

export default function Experience() {
  const wheel = useRef<Group>(null);
  const name = useExp((s) => s.state.name);
  const quality = useExp((s) => s.quality);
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
              dpr={PROFILES[quality].dpr}
              frameloop={paused ? "never" : "always"}
              shadows={PROFILES[quality].shadows}
              camera={{ near: 0.5, far: 50000, position: ARRIVAL_CAMERA.position.toArray() }}
            >
              {!pinnedQuality() && (
                <PerformanceMonitor onDecline={() => useExp.getState().setQuality("adaptive")} />
              )}
              <Suspense fallback={null}>
                <Environment />
                <Ocean />
                <Ship wheelRef={wheel} />
                <CameraRig />
                <Director wheel={wheel} />
              </Suspense>
            </Canvas>
          </CanvasBoundary>
        </div>
      )}
      <Nav />
      <Controls />
    </>
  );
}
