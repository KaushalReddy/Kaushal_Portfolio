"use client";

import { useMemo } from "react";
import { Cloud, Clouds, Environment as Hdri } from "@react-three/drei";
import { MeshLambertMaterial, Vector3 } from "three";
import { PROFILES } from "@/experience/quality";
import { useExp } from "@/experience/store";
import { SkyDome } from "./SkyDome";

/** Direction towards the sun; the sky, the directional light and the ocean's sun glint all follow it. */
// Midday, behind the arrival camera's right shoulder so the hull and sails face it. Phase 6 animates this towards sunset.
export const SUN = new Vector3(0.42, 0.56, -0.72).normalize();
export const ZENITH = "#1b58b5";
export const HORIZON = "#93c6ee"; // also the fog colour, so the sea fades into the sky

// [seed, position, bounds, volume]: placed either side of the hero text, inside the fog range.
const CLOUDS: [number, [number, number, number], [number, number, number], number][] = [
  [3, [-170, 100, 300], [60, 10, 18], 90],
  [8, [175, 118, 340], [70, 12, 18], 100],
  [13, [-60, 80, 460], [55, 8, 14], 70],
];

// Soft round puff for the cloud sprites, generated so there is no external texture download.
function puffTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  // Mostly opaque with a short falloff: crisp cumulus edges rather than haze.
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.6, "rgba(255,255,255,0.95)");
  r.addColorStop(0.85, "rgba(255,255,255,0.35)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return c.toDataURL();
}

export function Environment() {
  const puff = useMemo(() => puffTexture(), []);
  const shadows = useExp((s) => PROFILES[s.quality].shadows);
  return (
    <>
      <SkyDome sun={SUN} zenith={ZENITH} horizon={HORIZON} />
      {/* HDRI only lights and reflects; SkyDome draws the background. */}
      <Hdri files="/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr" environmentIntensity={0.8} />
      <directionalLight
        position={SUN.clone().multiplyScalar(100)}
        intensity={3.6}
        color="#fff0d4"
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      >
        {/* Ortho shadow frustum fitted around the 40 m ship and its 30 m masts. */}
        <orthographicCamera attach="shadow-camera" args={[-26, 26, 26, -26, 40, 170]} />
      </directionalLight>
      <fog attach="fog" args={[HORIZON, 400, 2400]} />
      <Clouds texture={puff} material={MeshLambertMaterial} limit={160}>
        {CLOUDS.map(([seed, position, bounds, volume]) => (
          <Cloud
            key={seed}
            seed={seed}
            position={position}
            bounds={bounds}
            volume={volume}
            segments={40}
            growth={6}
            fade={200}
            speed={0.05}
          />
        ))}
      </Clouds>
    </>
  );
}
