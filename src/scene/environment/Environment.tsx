"use client";

import { useMemo } from "react";
import { Cloud, Clouds, Environment as Hdri, Sky } from "@react-three/drei";
import { MeshLambertMaterial, Vector3 } from "three";

/** Direction towards the sun; the sky, the directional light and the ocean's sun glint all follow it. */
export const SUN = new Vector3(0.62, 0.42, -0.66).normalize();
export const HORIZON = "#cfe4f2"; // fog colour, matched to the sky near the horizon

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
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.5, "rgba(255,255,255,0.55)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return c.toDataURL();
}

export function Environment() {
  const puff = useMemo(() => puffTexture(), []);
  return (
    <>
      <Sky
        sunPosition={SUN.clone().multiplyScalar(1000)}
        turbidity={2.2}
        rayleigh={0.9}
        mieCoefficient={0.004}
        mieDirectionalG={0.85}
      />
      {/* HDRI only lights and reflects; the Sky shader draws the background. */}
      <Hdri files="/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr" environmentIntensity={1} />
      <directionalLight position={SUN.clone().multiplyScalar(100)} intensity={2.4} color="#fff3e0" />
      <fog attach="fog" args={[HORIZON, 150, 1100]} />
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
