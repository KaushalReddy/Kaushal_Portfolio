"use client";

import { Environment as Hdri } from "@react-three/drei";
import { PROFILES } from "@/experience/quality";
import { useExp } from "@/experience/store";
import { SkyBackdrop } from "./SkyBackdrop";
import { HORIZON_FOG, SKY_HDR, SKY_YAW, SUN } from "./sky";

export { SUN };

export function Environment() {
  const shadows = useExp((s) => PROFILES[s.quality].shadows);
  return (
    <>
      <SkyBackdrop />
      {/* Same photo as HDR: lighting and the ocean's cloud reflections. Rotated with the backdrop. */}
      <Hdri files={SKY_HDR} environmentIntensity={0.9} environmentRotation={[0, SKY_YAW, 0]} />
      {/* Aligned with the photo's sun (sky.ts), so the highlights and shadows agree with the sky. */}
      <directionalLight
        position={SUN.clone().multiplyScalar(100)}
        intensity={3.4}
        color="#fff0d4"
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      >
        {/* Ortho shadow frustum fitted around the 40 m ship and its 30 m masts. */}
        <orthographicCamera attach="shadow-camera" args={[-26, 26, 26, -26, 40, 170]} />
      </directionalLight>
      <fog attach="fog" args={[HORIZON_FOG, 400, 2400]} />
    </>
  );
}
