"use client";

import { useMemo } from "react";
import { BackSide, Color, ShaderMaterial, type Vector3 } from "three";

// Midday gradient sky: deep saturated blue at the zenith, lighter (still blue) at the horizon, plus the sun disc and glow.
const vertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w; // always at the far plane
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSun;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.55));
    float s = max(dot(d, uSun), 0.0);
    col += vec3(1.0, 0.95, 0.85) * (pow(s, 1200.0) * 6.0 + pow(s, 24.0) * 0.18);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function SkyDome({ sun, zenith, horizon }: { sun: Vector3; zenith: string; horizon: string }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uZenith: { value: new Color(zenith) },
          uHorizon: { value: new Color(horizon) },
          uSun: { value: sun },
        },
        side: BackSide,
        depthWrite: false,
        fog: false,
      }),
    [sun, zenith, horizon],
  );
  return (
    <mesh material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[1000, 32, 16]} />
    </mesh>
  );
}
