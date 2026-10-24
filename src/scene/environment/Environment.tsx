"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Environment as Hdri } from "@react-three/drei";
import { Color, MathUtils, Vector3, type DirectionalLight } from "three";
import { useShallow } from "zustand/react/shallow";
import { profileOf, useExp } from "@/experience/store";
import { rig } from "../CameraRig";
import { DRAFT } from "../ship/buoyancy";
import { shipPose } from "../ship/Ship";
import { ShadowFade, snapToTexels } from "./shadows";
import { SkyBackdrop } from "./SkyBackdrop";
import { HORIZON_FOG, SKY_HDR, SKY_YAW, SUN } from "./sky";

export { SUN };

// One shadow frustum over the whole ship (52 m, masts and rigging included), never resized, following the ship but
// snapped to whole shadow-map texels across the light so the map's grid never swims (shadows.ts). The sun's direction
// never changes. Resolution follows the quality step (4096 / 2048; changing it only reallocates the map, no shader
// recompiles), and the steps without shadows fade them out and stop drawing the map. Redrawn every frame while shown,
// in the same render as the ship's pose that frame (three draws the shadow pass after updating world matrices).
const FRUSTUM = { half: 26, near: 40, far: 170 };
const NORMAL_BIAS_TEXELS = 1.5;
/** PCF blur width in metres (the same softness at either map size). */
const SOFTNESS = 0.04;
// The key light warms and strengthens as the camera arrives at the helm, following the glide (rig.anchor 0 → 1).
const WIDE = { intensity: 3.4, color: new Color("#fff0d4") };
const HELM = { intensity: 4.1, color: new Color("#ffe4bd") };
const centre = new Vector3();

export function Environment() {
  const { shadows, shadowMap } = useExp(useShallow((s) => profileOf(s)));
  const light = useRef<DirectionalLight>(null);
  const shown = useRef(-1);
  const [fade] = useState(() => new ShadowFade(shadows));

  useLayoutEffect(() => {
    const l = light.current;
    if (!l) return;
    const texel = (2 * FRUSTUM.half) / shadowMap;
    l.shadow.mapSize.set(shadowMap, shadowMap);
    l.shadow.normalBias = texel * NORMAL_BIAS_TEXELS;
    l.shadow.radius = SOFTNESS / texel;
    l.shadow.map?.dispose(); // reallocated at the new size on the next shadow pass
    l.shadow.map = null;
    // Draw it once (layout effect: before the first frame) even on a step that starts without shadows: with no map, materials sample three's 1×1 fallback,
    // which ANGLE-Metal rejects (sampler mismatch), and the ship and ocean are not drawn at all.
    l.shadow.needsUpdate = true;
  }, [shadowMap]);

  useFrame((_, dt) => {
    const l = light.current;
    if (!l) return;
    l.shadow.autoUpdate = fade.update(shadows, Math.min(dt, 0.1));
    l.shadow.intensity = fade.value;
    if (l.shadow.autoUpdate) {
      // The ship's origin (at rest, the world origin), snapped to the map's texels.
      centre.setFromMatrixPosition(shipPose);
      centre.y += DRAFT;
      snapToTexels(centre, SUN, (2 * FRUSTUM.half) / shadowMap, l.target.position);
      l.position.copy(l.target.position).addScaledVector(SUN, 100);
      l.target.updateMatrixWorld();
    }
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
