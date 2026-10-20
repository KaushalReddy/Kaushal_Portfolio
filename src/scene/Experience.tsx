"use client";

import { Suspense, useEffect, useRef } from "react";
import { Canvas } from "@react-three/fiber";
import gsap from "gsap";
import type { Group } from "three";
import { audio } from "@/audio/audio";
import { Director } from "@/experience/director";
import { HELM_CAMERA } from "@/experience/sequences/helmToMast";
import { useExp } from "@/experience/store";
import { hasWebGL2 } from "@/lib/webgl";
import { Controls } from "@/ui/Controls";
import { Fallback } from "@/ui/Fallback";
import { CameraRig } from "./CameraRig";
import { Ship } from "./ship/Ship";

export default function Experience() {
  const wheel = useRef<Group>(null);
  const fallback = useExp((s) => s.state.name === "fallback");

  useEffect(() => {
    if (!hasWebGL2()) return useExp.getState().dispatch({ type: "NO_WEBGL" });
    audio.load();
    // ?test=fast runs every timeline 50× faster for end-to-end tests.
    if (new URLSearchParams(location.search).get("test") === "fast") gsap.globalTimeline.timeScale(50);
  }, []);

  if (fallback) return <Fallback />;

  return (
    <>
      <div className="fixed inset-0">
        <Canvas
          dpr={[1, 2]}
          camera={{ fov: 45, near: 0.1, far: 500, position: HELM_CAMERA.position.toArray() }}
        >
          <color attach="background" args={["#9fd3f5"]} />
          <fog attach="fog" args={["#cfe9fb", 60, 220]} />
          <hemisphereLight args={["#dff1ff", "#1b4f7a", 0.9]} />
          <directionalLight position={[20, 30, 10]} intensity={2.2} />
          {/* shortcut: flat placeholder sea, replaced by the Gerstner ocean shader in Phase 1. */}
          <mesh rotation-x={-Math.PI / 2} position-y={-0.3}>
            <planeGeometry args={[500, 500]} />
            <meshStandardMaterial color="#1f6fa8" roughness={0.3} />
          </mesh>
          <Suspense fallback={null}>
            <Ship wheelRef={wheel} />
            <CameraRig />
            <Director wheel={wheel} />
          </Suspense>
        </Canvas>
      </div>
      <Controls />
    </>
  );
}
