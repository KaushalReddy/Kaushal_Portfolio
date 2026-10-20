"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial, Vector2, Vector4 } from "three";
import { PROFILES } from "@/experience/quality";
import { useExp } from "@/experience/store";
import { SUN } from "../environment/Environment";
import { MAX_WAVES, WAVES } from "./waves";

/** Half-length (z) and half-beam (x) of an ellipse that fits inside the hull at the waterline, in metres. */
export const HULL_FOOTPRINT = [13, 3.4] as const;
const RADIUS = 3000; // fog hides the rim well before this
const INNER = 0.3; // first ring radius, metres

/**
 * Polar grid centred on the camera: `segments` vertices per ring, ring spacing equal to the arc spacing (dr = 2πr/M),
 * so triangles stay square-ish and shrink to centimetres under the camera while growing smoothly to the horizon.
 */
function oceanGeometry(segments: number) {
  const radii = [0, INNER];
  while (radii.at(-1)! < RADIUS) radii.push(radii.at(-1)! * (1 + (2 * Math.PI) / segments));
  const pos: number[] = [0, 0, 0];
  for (let r = 1; r < radii.length; r++)
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * 2 * Math.PI;
      pos.push(Math.cos(a) * radii[r], 0, Math.sin(a) * radii[r]);
    }
  const index: number[] = [];
  const v = (r: number, s: number) => 1 + (r - 1) * segments + (s % segments);
  for (let s = 0; s < segments; s++) index.push(0, v(1, s + 1), v(1, s));
  for (let r = 1; r < radii.length - 1; r++)
    for (let s = 0; s < segments; s++)
      index.push(v(r, s), v(r, s + 1), v(r + 1, s), v(r, s + 1), v(r + 1, s + 1), v(r + 1, s));
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  return geo;
}

// Shared by both stages. Mirrors `displace()` in waves.ts; `fade` attenuates waves too short for the vertex grid
// (vertex stage) or for the pixel footprint (fragment stage), the usual band-limiting that stops aliasing and shimmer.
const common = /* glsl */ `
  uniform float uTime;
  uniform int uWaveCount;
  uniform vec4 uWaves[${MAX_WAVES}];  // dirX, dirZ, k, amp
  uniform vec2 uWaves2[${MAX_WAVES}]; // omega, q
  uniform vec2 uCenter;               // camera xz: the grid follows it
  uniform float uSegments;
  varying vec2 vP0;                   // undisplaced world xz

  // Vertex spacing of the polar grid at this point (radial = arc spacing).
  float gridSpacing(vec2 p0) { return max(0.06, length(p0 - uCenter) * 6.2832 / uSegments); }

  float waveFade(int i, float spacing) {
    float wavelength = 6.2832 / uWaves[i].z;
    return smoothstep(3.0, 6.0, wavelength / spacing);
  }

  // Position, unnormalised tangents (for the normal) and the horizontal Jacobian (< 1 where crests squeeze into foam).
  void gerstner(vec2 p0, float vertexSpacing, float pixelFootprint, out vec3 p, out vec3 n, out float jacobian) {
    p = vec3(p0.x, 0.0, p0.y);
    vec3 dx = vec3(1.0, 0.0, 0.0);
    vec3 dz = vec3(0.0, 0.0, 1.0);
    for (int i = 0; i < ${MAX_WAVES}; i++) {
      if (i >= uWaveCount) break;
      float f = waveFade(i, vertexSpacing) * waveFade(i, pixelFootprint * 0.75);
      vec2 d = uWaves[i].xy;
      float k = uWaves[i].z, a = uWaves[i].w * f, q = uWaves2[i].y;
      float th = k * dot(d, p0) - uWaves2[i].x * uTime;
      float c = cos(th), s = sin(th);
      p += vec3(q * a * d.x * c, a * s, q * a * d.y * c);
      float qak = q * a * k, ak = a * k;
      dx += vec3(-qak * d.x * d.x * s, ak * d.x * c, -qak * d.x * d.y * s);
      dz += vec3(-qak * d.x * d.y * s, ak * d.y * c, -qak * d.y * d.y * s);
    }
    n = normalize(cross(dz, dx));
    jacobian = dx.x * dz.z - dx.z * dz.x;
  }
`;

const vertexPars = /* glsl */ `
  ${common}
  varying vec3 vWorld;
`;

const fragmentPars = /* glsl */ `
  ${common}
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec2 uHull;
  uniform vec3 uSunDir;
  varying vec3 vWorld;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // Value noise with analytic derivatives (xy = gradient, z = value): smooth ripple normals without a texture.
  vec3 noised(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
    float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
    return vec3(du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx), a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y);
  }
  // Two ripple scales in different directions and rotations, so neither tiles visibly; each fades by pixel footprint.
  vec2 rippleSlope(vec2 p, float footprint, out float kept) {
    const mat2 R1 = mat2(0.8, -0.6, 0.6, 0.8);
    const mat2 R2 = mat2(0.28, 0.96, -0.96, 0.28);
    float f1 = smoothstep(2.0, 6.0, 2.2 / footprint), f2 = smoothstep(2.0, 6.0, 0.7 / footprint);
    // Chain rule: d/dp n(R p / s) = Rᵀ ∇n / s.
    vec2 g1 = transpose(R1) * noised(R1 * p / 2.2 + vec2(0.21, 0.13) * uTime).xy / 2.2;
    vec2 g2 = transpose(R2) * noised(R2 * p / 0.7 - vec2(0.17, 0.31) * uTime).xy / 0.7;
    kept = (f1 + f2) * 0.5;
    return g1 * 0.24 * f1 + g2 * 0.1 * f2;
  }
  float fbm(vec2 p, float footprint) {
    float v = 0.0, amp = 0.55, scale = 0.45;
    for (int i = 0; i < 3; i++) {
      v += amp * noised(p * scale).z * smoothstep(1.5, 4.0, 1.0 / (scale * footprint));
      amp *= 0.5;
      scale *= 2.7;
    }
    return v;
  }
`;

function oceanMaterial() {
  const uniforms = {
    uTime: { value: 0 },
    uWaveCount: { value: MAX_WAVES },
    uWaves: { value: WAVES.map((w) => new Vector4(w.dirX, w.dirZ, w.k, w.amp)) },
    uWaves2: { value: WAVES.map((w) => new Vector2(w.omega, w.q)) },
    uCenter: { value: new Vector2() },
    uSegments: { value: 384 },
    uDeep: { value: new Color("#021d40") }, // sapphire body of the water; troughs go darker still
    uShallow: { value: new Color("#1a9aa0") }, // turquoise, only where crests are thin and backlit by the sun
    uHull: { value: new Vector2(HULL_FOOTPRINT[0], HULL_FOOTPRINT[1]) },
    uSunDir: { value: SUN.clone() },
  };
  // Standard PBR keeps sun specular, HDRI reflection with Fresnel (stronger towards the horizon), fog and tone mapping.
  const mat = new MeshStandardMaterial({ roughness: 0.14, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${vertexPars}`)
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `vec2 p0 = position.xz + uCenter;
        vec3 gP, gN; float gJ;
        gerstner(p0, gridSpacing(p0), 0.0, gP, gN, gJ);
        vP0 = p0;
        vec3 objectNormal = gN;`,
      )
      .replace("#include <begin_vertex>", "vec3 transformed = gP;\nvWorld = gP;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${fragmentPars}`)
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        // Per-pixel surface from the same waves: no facets between vertices, and band-limited to the pixel footprint.
        float footprint = max(length(fwidth(vP0)), 1e-4);
        vec3 sP, sN; float sJ;
        gerstner(vP0, gridSpacing(vP0), footprint, sP, sN, sJ);
        float kept;
        vec2 slope = rippleSlope(vP0, footprint, kept);
        vec3 worldNormal = normalize(sN - vec3(slope.x, 0.0, slope.y));
        normal = normalize(mat3(viewMatrix) * worldNormal);
        // Specular anti-aliasing: detail filtered out of the normal becomes roughness, so the far glint softens, not sparkles.
        roughnessFactor = mix(0.42, roughnessFactor, kept);

        // Body: sapphire, darker in troughs. Turquoise only on high crests the sun shines through towards the camera.
        vec3 viewDir = normalize(cameraPosition - sP);
        float trough = smoothstep(0.4, -0.7, sP.y);
        float backlit = pow(max(dot(-viewDir.xz, uSunDir.xz) * 0.5 + 0.5, 0.0), 3.0);
        float thinCrest = smoothstep(0.35, 1.0, sP.y) * backlit;
        diffuseColor.rgb = mix(uDeep * mix(1.0, 0.55, trough), uShallow, thinCrest * 0.7);

        // The ship never moves horizontally, so a fixed ellipse inside its waterline keeps water out of the hold.
        float hull = dot(vWorld.xz / uHull.yx, vWorld.xz / uHull.yx);

        // Foam: whitecaps where crests are squeezed and white water lapping the hull, as soft-edged noise streaks.
        float camDist = length(vViewPosition);
        // Edge softness from the pixel footprint (fbm changes by ~1 per 0.5 m), so foam is never sharper than a pixel.
        // Not fwidth(): the noise below only runs where foam can appear, and derivatives are undefined inside branches.
        float edge = 0.12 + min(2.0 * footprint, 0.15);
        float whitecap = 0.0;
        if (sJ < 0.92) {
          float field = fbm(vP0 + vec2(0.04, 0.0) * uTime, footprint) * 0.6
            + fbm(vP0 * vec2(2.4, 0.8) - vec2(0.0, 0.08) * uTime, footprint) * 0.4;
          // Close to the camera a whitecap is a large blotch; keep only a faint streak there.
          whitecap = smoothstep(0.92, 0.76, sJ) * smoothstep(0.5 - edge, 0.5 + edge, field)
            * mix(0.15, 1.0, smoothstep(45.0, 150.0, camDist))
            * mix(1.0, 0.35, smoothstep(250.0, 800.0, camDist)); // far caps are sub-pixel: keep coverage, not glare
        }
        // The hull's real waterline sits at ellipse value ≈ 1.3 (stern) to 1.55 (sides). White water hugs it as streaks
        // stretched along the hull, with a ragged outer reach, rather than one solid band.
        float hullBand = 0.0;
        if (hull < 2.1) {
          float lapN = fbm(vP0 * vec2(1.3, 0.4) + vec2(0.0, 0.25) * uTime, footprint);
          hullBand = smoothstep(1.5 + 0.6 * lapN, 1.25, hull)
            * smoothstep(0.2 - edge, 0.44 + edge, lapN + 0.12 * sin(uTime * 1.3 + vP0.y * 0.7));
        }
        float foam = clamp(max(whitecap, hullBand), 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 0.97), foam);
        roughnessFactor = mix(roughnessFactor, 0.9, foam);
        // After every derivative (fwidth) above: they are undefined once a fragment may have discarded.
        if (hull < 1.0) discard;`,
      );
  };
  return { mat, uniforms };
}

// One ocean per page, so the material is a module singleton.
const { mat, uniforms } = oceanMaterial();

export function Ocean() {
  const quality = useExp((s) => s.quality);
  const { oceanSegments, waves } = PROFILES[quality];
  const geometry = useMemo(() => oceanGeometry(oceanSegments), [oceanSegments]);

  useFrame(({ clock, camera }) => {
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uWaveCount.value = waves;
    uniforms.uSegments.value = oceanSegments;
    uniforms.uCenter.value.set(camera.position.x, camera.position.z);
  });

  return <mesh geometry={geometry} material={mat} frustumCulled={false} />;
}
