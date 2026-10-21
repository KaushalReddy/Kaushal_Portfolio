"use client";

import { useEffect, useRef } from "react";
import { Environment as Hdri } from "@react-three/drei";
import { Vector3, type DirectionalLight, type OrthographicCamera } from "three";
import { profileOf, useExp } from "@/experience/store";
import { SkyBackdrop } from "./SkyBackdrop";
import { HORIZON_FOG, SKY_HDR, SKY_YAW, SUN } from "./sky";

export { SUN };

/** Rest-world point the helm shadows centre on (helm base + draft, see ship/Helm.tsx HELM_BASE). */
const HELM_FOCUS = new Vector3(0, 4.2, -8.9);

// Whole ship: a 52 m frustum. At the helm: a 9 m one around the wheel, so its shadows on the deck are sharp.
const WIDE = { half: 26, near: 40, far: 170, intensity: 3.4, color: "#fff0d4" };
const HELM = { half: 4.5, near: 10, far: 90, intensity: 4.1, color: "#ffe4bd" }; // warmer, stronger key at the helm

export function Environment() {
  const shadows = useExp((s) => profileOf(s).shadows);
  const atHelm = useExp((s) => s.state.name === "intro");
  const light = useRef<DirectionalLight>(null);

  useEffect(() => {
    const l = light.current;
    if (!l) return;
    const f = atHelm ? HELM : WIDE;
    const centre = atHelm ? HELM_FOCUS : new Vector3();
    l.position.copy(centre).addScaledVector(SUN, atHelm ? 40 : 100);
    l.target.position.copy(centre);
    l.target.updateMatrixWorld();
    l.intensity = f.intensity;
    l.color.set(f.color);
    const cam = l.shadow.camera as OrthographicCamera;
    Object.assign(cam, {
      left: -f.half,
      right: f.half,
      top: f.half,
      bottom: -f.half,
      near: f.near,
      far: f.far,
    });
    cam.updateProjectionMatrix();
    l.shadow.needsUpdate = true;
  }, [atHelm]);

  return (
    <>
      <SkyBackdrop />
      {/* Same photo as HDR: lighting and the ocean's cloud reflections. Rotated with the backdrop. */}
      <Hdri files={SKY_HDR} environmentIntensity={0.9} environmentRotation={[0, SKY_YAW, 0]} />
      {/* Aligned with the photo's sun (sky.ts), so the highlights and shadows agree with the sky. */}
      <directionalLight
        ref={light}
        position={SUN.clone().multiplyScalar(100)}
        intensity={WIDE.intensity}
        color={WIDE.color}
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[-WIDE.half, WIDE.half, WIDE.half, -WIDE.half, WIDE.near, WIDE.far]}
        />
      </directionalLight>
      <fog attach="fog" args={[HORIZON_FOG, 400, 2400]} />
    </>
  );
}
