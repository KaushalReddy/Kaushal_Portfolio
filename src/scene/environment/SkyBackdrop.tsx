"use client";

import { useMemo, useState } from "react";
import { useTexture } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import {
  BackSide,
  Color,
  LinearFilter,
  Matrix3,
  Matrix4,
  MathUtils,
  RepeatWrapping,
  SRGBColorSpace,
  ShaderMaterial,
  Vector2,
} from "three";
import { profileOf, useExp } from "@/experience/store";
import { BAND_DEG, HORIZON_FILL, SKY_BAND, SKY_YAW, ZENITH_FILL } from "./sky";

// Static photographed sky: the sharp LDR band (horizon to 45°) on a dome, sampled with the same rotation as the HDR environment.
// The dome is centred on the camera wherever it is (a sky at infinity: no parallax, never seen from outside). It used to
// sit at the world origin with a 1 km radius, so the island's orbit camera (0.7–2 km from the origin) was outside it:
// most directions then showed the bare clear colour behind a hard edge, the dome's silhouette (owner, 2026-11-01).
const vertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.0);
    gl_Position.z = gl_Position.w; // always at the far plane
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uBand;
  uniform mat3 uRot;      // world → photo direction (transpose of the sky yaw), as three does for envMapRotation
  uniform vec2 uRange;    // band bottom/top elevation, radians
  uniform vec3 uZenith, uHorizon;
  varying vec3 vDir;
  void main() {
    vec3 d = uRot * normalize(vDir);
    float el = asin(clamp(d.y, -1.0, 1.0));
    // Below 0.6° the dome shows the photo's horizon row, the colour the far sea dissolves into: no seam between them.
    float elS = max(el, radians(0.6));
    vec2 uv = vec2(atan(d.z, d.x) / 6.28318530718 + 0.5, clamp((elS - uRange.x) / (uRange.y - uRange.x), 0.0, 1.0));
    vec3 col = texture2D(uBand, uv).rgb;
    // Above the band: its own top row, fading into the measured top colour so the zenith has no seam or pinch.
    col = mix(col, uZenith, smoothstep(uRange.y, uRange.y + 0.45, el));
    // Just above the horizon the photo eases into its own horizon row (the colour the sea dissolves into): a soft band.
    // Averaged over ±4° round, as the sea's horizon colour is (Ocean.tsx horizonColor), so the two meet seamlessly.
    float hv = (radians(0.6) - uRange.x) / (uRange.y - uRange.x);
    vec3 hrow = vec3(0.0);
    for (int i = -2; i <= 2; i++) hrow += texture2D(uBand, vec2(uv.x + float(i) * 0.0056, hv)).rgb;
    hrow /= 5.0;
    // Below the horizon (seen past the sea's far edge from high up, over the island) that row stretched down would
    // streak: it settles into the row's average colour instead.
    hrow = mix(uHorizon, hrow, smoothstep(radians(-1.5), radians(0.6), el));
    col = mix(hrow, col, smoothstep(radians(0.6), radians(1.8), el));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export function SkyBackdrop() {
  const maxTexture = useThree((s) => s.gl.capabilities.maxTextureSize);
  // Chosen once: a later quality step must not re-suspend the scene to swap the backdrop.
  const [url] = useState(() =>
    profileOf(useExp.getState()).sharpSky && maxTexture >= 8192 ? SKY_BAND.high : SKY_BAND.adaptive,
  );
  const band = useTexture(url, (t) => {
    t.colorSpace = SRGBColorSpace;
    t.wrapS = RepeatWrapping;
    t.generateMipmaps = false; // ~1 texel per pixel at 45° FOV, and no mip seam at the atan wrap
    t.minFilter = LinearFilter;
  });

  const material = useMemo(() => {
    const rot = new Matrix3().setFromMatrix4(new Matrix4().makeRotationY(SKY_YAW)).transpose();
    return new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uBand: { value: band },
        uRot: { value: rot },
        uRange: { value: new Vector2(MathUtils.degToRad(BAND_DEG.bottom), MathUtils.degToRad(BAND_DEG.top)) },
        uZenith: { value: new Color(ZENITH_FILL) },
        uHorizon: { value: new Color(HORIZON_FILL) },
      },
      side: BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false, // the JPEG is already tone-mapped: show it as photographed
    });
  }, [band]);

  return (
    <mesh material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[1000, 64, 32]} />
    </mesh>
  );
}
