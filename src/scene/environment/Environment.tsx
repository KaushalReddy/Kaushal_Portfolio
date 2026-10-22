"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Environment as Hdri } from "@react-three/drei";
import { Color, MathUtils, type DirectionalLight } from "three";
import { useShallow } from "zustand/react/shallow";
import { profileOf, useExp } from "@/experience/store";
import { rig } from "../CameraRig";
import { SkyBackdrop } from "./SkyBackdrop";
import { HORIZON_FOG, SKY_HDR, SKY_YAW, SUN } from "./sky";

export { SUN };

// One shadow frustum over the whole ship (52 m, masts and rigging included), never moved or resized, so no shadow ever
// drops out of it. Its resolution follows the quality step (4096 / 2048 / 1024 redrawn every other frame); changing
// it only reallocates the map, so no shader recompiles. Normal bias scales with the texel (no acne, no peter-panning).
const FRUSTUM = { half: 26, near: 40, far: 170 };
const NORMAL_BIAS_TEXELS = 1.5;
// The key light warms and strengthens as the camera arrives at the helm, following the glide (rig.anchor 0 → 1).
const WIDE = { intensity: 3.4, color: new Color("#fff0d4") };
const HELM = { intensity: 4.1, color: new Color("#ffe4bd") };

export function Environment() {
  const { shadowMap, shadowEveryOther } = useExp(useShallow((s) => profileOf(s)));
  const light = useRef<DirectionalLight>(null);
  const shown = useRef(-1);
  const frame = useRef(0);

  useEffect(() => {
    const l = light.current;
    if (!l) return;
    l.shadow.mapSize.set(shadowMap, shadowMap);
    l.shadow.normalBias = ((2 * FRUSTUM.half) / shadowMap) * NORMAL_BIAS_TEXELS;
    l.shadow.map?.dispose(); // reallocated at the new size on the next shadow pass
    l.shadow.map = null;
    l.shadow.autoUpdate = !shadowEveryOther;
    l.shadow.needsUpdate = true;
  }, [shadowMap, shadowEveryOther]);

  useFrame(() => {
    const l = light.current;
    if (!l) return;
    if (shadowEveryOther && frame.current++ % 2 === 0) l.shadow.needsUpdate = true;
    const k = MathUtils.smoothstep(rig.anchor, 0.4, 1);
    if (Math.abs(k - shown.current) < 1e-4) return;
    shown.current = k;
    l.intensity = MathUtils.lerp(WIDE.intensity, HELM.intensity, k);
    l.color.lerpColors(WIDE.color, HELM.color, k);
  });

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
        castShadow
        shadow-bias={-0.0003}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[-FRUSTUM.half, FRUSTUM.half, FRUSTUM.half, -FRUSTUM.half, FRUSTUM.near, FRUSTUM.far]}
        />
      </directionalLight>
      <fog attach="fog" args={[HORIZON_FOG, 400, 2400]} />
    </>
  );
}
