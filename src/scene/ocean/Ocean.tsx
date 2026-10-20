"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix3,
  Matrix4,
  MeshPhysicalMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Texture,
} from "three";
import { PROFILES } from "@/experience/quality";
import { useExp } from "@/experience/store";
import { SUN } from "../environment/Environment";
import { BAND_DEG, SKY_BAND, SKY_YAW } from "../environment/sky";
import { MAX_WAVES, WAVES, WIND_DEG } from "./waves";

/** Half-length (z) and half-beam (x) of an ellipse that fits inside the hull at the waterline, in metres. */
export const HULL_FOOTPRINT = [13, 3.4] as const;
const RADIUS = 3000;
const INNER = 0.3; // first ring radius, metres

// Owner-approved palette (sRGB display colours; THREE.Color converts them to linear).
export const OCEAN_PALETTE = {
  deep: "#123D69", // water body / absorption: troughs and steep downward views near the ship
  main: "#087FAD", // dominant scattered colour at mid distance
  sunlit: "#27B7C5", // subsurface transmission: thin crests lit from behind, around foam
  skyReflection: "#80B8E8", // Fresnel sky reflection towards the horizon, and the haze band
};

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

// Shared by both stages. Mirrors `displace()` in waves.ts. Waves are sorted longest first, so once one is filtered out
// (too short for the vertex grid or the pixel) every later one is too, and the loop can stop.
const common = /* glsl */ `
  uniform float uTime;
  uniform int uDisplaced;             // waves that move vertices (and buoyancy)
  uniform int uNormalWaves;           // waves in the per-pixel normal
  uniform vec4 uWaves[${MAX_WAVES}];  // dirX, dirZ, k, amp
  uniform vec3 uWaves2[${MAX_WAVES}]; // omega, q, phase
  uniform vec2 uCenter;               // camera xz: the grid follows it
  uniform float uSegments;
  varying vec2 vP0;                   // undisplaced world xz

  float gridSpacing(vec2 p0) { return max(0.06, length(p0 - uCenter) * 6.2832 / uSegments); }
  // 1 while a wave spans >= 6 samples, 0 below 3: the usual band-limit against aliasing.
  float bandLimit(float k, float spacing) { return smoothstep(3.0, 6.0, 6.2832 / (k * spacing)); }

  vec3 displaced(vec2 p0, float spacing) {
    vec3 p = vec3(p0.x, 0.0, p0.y);
    for (int i = 0; i < ${MAX_WAVES}; i++) {
      if (i >= uDisplaced) break;
      float f = bandLimit(uWaves[i].z, spacing);
      if (f <= 0.0) break;
      vec2 d = uWaves[i].xy;
      float a = uWaves[i].w * f;
      float th = uWaves[i].z * dot(d, p0) - uWaves2[i].x * uTime + uWaves2[i].z;
      p += vec3(uWaves2[i].y * a * d.x * cos(th), a * sin(th), uWaves2[i].y * a * d.y * cos(th));
    }
    return p;
  }
`;

const vertexPars = /* glsl */ `
  ${common}
  varying vec3 vWorld;
`;

const fragmentPars = /* glsl */ `
  ${common}
  uniform vec3 uDeep, uMain, uSunlit, uSkyReflection;
  uniform sampler2D uBand;
  uniform mat3 uSkyRot;
  uniform vec2 uBandRange;
  uniform vec2 uHull;
  uniform vec3 uSunDir;
  uniform vec2 uWind;
  uniform float uReflectScale, uReflectTint, uHazeDistance;
  varying vec3 vWorld;

  struct Surface { vec3 normal; float lostVariance; float jacobian; float height; };

  // Analytic Gerstner normal from every wave the pixel can resolve; the slope variance of waves filtered out is returned
  // so it can become roughness (Toksvig/LEAN-style): far water gets smoothly rougher instead of sparkling or streaking.
  Surface surface(vec2 p0, float vertexSpacing, float footprint) {
    vec3 dx = vec3(1.0, 0.0, 0.0), dz = vec3(0.0, 0.0, 1.0);
    float lost = 0.0, height = 0.0;
    for (int i = 0; i < ${MAX_WAVES}; i++) {
      if (i >= uNormalWaves) break;
      float k = uWaves[i].z, a0 = uWaves[i].w;
      float f = bandLimit(k, footprint);
      // Displaced waves also follow the vertex band-limit, so shading matches the silhouette.
      if (i < uDisplaced) f *= bandLimit(k, vertexSpacing);
      lost += (1.0 - f * f) * 0.5 * (k * a0) * (k * a0);
      if (f <= 0.0) continue; // later waves only add lost variance: cheap
      vec2 d = uWaves[i].xy;
      float a = a0 * f, q = uWaves2[i].y;
      float th = k * dot(d, p0) - uWaves2[i].x * uTime + uWaves2[i].z;
      float c = cos(th), s = sin(th);
      float qak = q * a * k, ak = a * k;
      dx += vec3(-qak * d.x * d.x * s, ak * d.x * c, -qak * d.x * d.y * s);
      dz += vec3(-qak * d.x * d.y * s, ak * d.y * c, -qak * d.y * d.y * s);
      if (i < uDisplaced) height += a * s;
    }
    Surface o;
    o.normal = normalize(cross(dz, dx));
    o.lostVariance = lost;
    o.jacobian = dx.x * dz.z - dx.z * dz.x; // < 1 where crests pinch: whitecaps
    o.height = height;
    return o;
  }

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  // Foam breakup in a wind-aligned frame (short streaks along the wind), octaves dropped below the pixel footprint.
  float foamNoise(vec2 p, float footprint) {
    vec2 q = vec2(dot(p, uWind), dot(p, vec2(-uWind.y, uWind.x))) * vec2(0.6, 1.4);
    float v = 0.0, amp = 0.5, scale = 0.7;
    for (int i = 0; i < 3; i++) {
      v += amp * vnoise(q * scale + float(i) * 7.3 + uTime * 0.05) * smoothstep(1.5, 4.0, 1.0 / (scale * footprint));
      amp *= 0.5;
      scale *= 2.3;
    }
    return v / 0.875;
  }
  // The photographed sky just above the horizon in this view direction: what the far sea must dissolve into.
  vec3 horizonColor(vec3 dir) {
    vec3 d = uSkyRot * normalize(vec3(dir.x, 0.0, dir.z));
    float el = radians(0.6);
    vec2 uv = vec2(atan(d.z, d.x) / 6.28318530718 + 0.5, (el - uBandRange.x) / (uBandRange.y - uBandRange.x));
    return pow(texture2D(uBand, uv).rgb, vec3(2.2)); // sRGB photo → linear, matching the rest of this shader
  }
  vec3 softClip(vec3 x) { return mix(x, 0.8 + 0.2 * (1.0 - exp(-(x - 0.8) / 0.2)), step(0.8, x)); }
`;

function oceanMaterial() {
  const lin = (hex: string) => new Color(hex); // ColorManagement: sRGB hex → linear working space
  const uniforms = {
    uTime: { value: 0 },
    uDisplaced: { value: 16 },
    uNormalWaves: { value: MAX_WAVES },
    uWaves: { value: WAVES.map((w) => new Vector4(w.dirX, w.dirZ, w.k, w.amp)) },
    uWaves2: { value: WAVES.map((w) => new Vector3(w.omega, w.q, w.phase)) },
    uCenter: { value: new Vector2() },
    uSegments: { value: 384 },
    uDeep: { value: lin(OCEAN_PALETTE.deep) },
    uMain: { value: lin(OCEAN_PALETTE.main) },
    uSunlit: { value: lin(OCEAN_PALETTE.sunlit) },
    uSkyReflection: { value: lin(OCEAN_PALETTE.skyReflection) },
    uBand: { value: null as unknown as Texture },
    uSkyRot: { value: new Matrix3().setFromMatrix4(new Matrix4().makeRotationY(SKY_YAW)).transpose() },
    uBandRange: { value: new Vector2((BAND_DEG.bottom * Math.PI) / 180, (BAND_DEG.top * Math.PI) / 180) },
    uHull: { value: new Vector2(HULL_FOOTPRINT[0], HULL_FOOTPRINT[1]) },
    uSunDir: { value: SUN.clone() },
    uWind: { value: new Vector2(Math.cos((WIND_DEG * Math.PI) / 180), Math.sin((WIND_DEG * Math.PI) / 180)) },
    uReflectScale: { value: 1.0 },
    uReflectTint: { value: 0.65 },
    uHazeDistance: { value: 1400 },
  };
  // Physical PBR for the reflections: ior 1.333 gives Schlick Fresnel with F0 = 0.02, GGX sun specular from the light
  // aligned with the photo's sun, and roughness-correct PMREM sampling of the photographed sky. Diffuse is off (water
  // scatters from its body, added below as emission weighted by 1 − F). Not tone-mapped, like the sky photo it meets at
  // the horizon, so the palette's display colours are reachable; highlights get a soft clip instead.
  const mat = new MeshPhysicalMaterial({ color: 0x000000, ior: 1.333, roughness: 0.06, metalness: 0 });
  mat.toneMapped = false;
  mat.fog = false; // the aerial-perspective haze below replaces scene fog
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${vertexPars}`)
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `vec2 p0 = position.xz + uCenter;
        vec3 gP = displaced(p0, gridSpacing(p0));
        vP0 = p0;
        vec3 objectNormal = vec3(0.0, 1.0, 0.0); // the fragment stage computes the real normal per pixel`,
      )
      .replace("#include <begin_vertex>", "vec3 transformed = gP;\nvWorld = gP;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${fragmentPars}`)
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `#include <roughnessmap_fragment>
        // Per-pixel surface (derivatives first: they are undefined after the hull discard below).
        float footprint = max(length(fwidth(vP0)), 1e-4);
        Surface S = surface(vP0, gridSpacing(vP0), footprint);
        // GGX alpha² grows by the filtered-out slope variance (×2 for two axes), from crisp facets near the camera.
        float alpha = sqrt(pow2(pow2(roughnessFactor)) + 2.0 * (S.lostVariance + 0.003)) /* + sub-0.5 m wind ripples, never modelled as waves */;
        roughnessFactor = clamp(sqrt(alpha), 0.06, 0.6);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        normal = normalize(mat3(viewMatrix) * S.normal);`,
      )
      .replace(
        "#include <lights_fragment_maps>",
        /* glsl */ `// A reflection ray aimed below the horizon would, on a real sea, hit the next wave and see near-horizon sky; the
        // environment map's lower hemisphere is dark ground instead, which painted dark streaks across grazing water.
        // Bend the normal so the sampled reflection never dips below ~2° (sky lookup only; geometry and sun glint unchanged).
        {
          vec3 rw = (vec4(reflect(-geometryViewDir, geometryNormal), 0.0) * viewMatrix).xyz;
          if (rw.y < 0.04) {
            vec3 rv = (viewMatrix * vec4(normalize(vec3(rw.x, 0.0, rw.z)) * 0.9992 + vec3(0.0, 0.04, 0.0), 0.0)).xyz;
            geometryNormal = normalize(geometryViewDir + normalize(rv));
          }
        }
        #include <lights_fragment_maps>`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
        vec3 toFrag = normalize(vWorld - cameraPosition);
        float NdotV = clamp(dot(S.normal, -toFrag), 0.0, 1.0);
        float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
        float dist = length(vWorld.xz - cameraPosition.xz);
        // Body: Deep water in troughs and looking steeply down near the ship, Main ocean at mid distance.
        float down = smoothstep(0.05, 0.35, -toFrag.y) * (1.0 - smoothstep(80.0, 320.0, dist));
        float trough = smoothstep(0.1, -0.6, S.height);
        vec3 body = mix(uMain, uDeep, clamp(max(down, trough * 0.8), 0.0, 1.0));
        // Hull contact: the water darkens where it meets the hull (shadowed, no sky light).
        float hull = dot(vWorld.xz / uHull.yx, vWorld.xz / uHull.yx);
        body *= mix(0.45, 1.0, smoothstep(1.05, 1.5, hull));
        // Subsurface Sunlit water: only thin crests lit from behind (looking towards the sun through them).
        float backlit = pow(clamp(dot(toFrag.xz, uSunDir.xz) / max(length(toFrag.xz) * length(uSunDir.xz), 1e-3), 0.0, 1.0), 2.0);
        float crest = smoothstep(0.05, 0.45, S.height) * smoothstep(1.0, 0.85, S.jacobian + 0.1);
        totalEmissiveRadiance = body * (1.0 - fresnel) + uSunlit * crest * backlit * 1.3;`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        // Full-strength reflections (scaling them down made high-Fresnel wave backs the darkest pixels: dark streaks).
        // Their hue is steered towards the Sky reflection colour at equal brightness, so cloud reflections still read
        // and the far sea averages that blue rather than the photo's grey horizon haze.
        float lum = dot(totalSpecular, vec3(0.2126, 0.7152, 0.0722));
        vec3 tinted = uSkyReflection * lum / dot(uSkyReflection, vec3(0.2126, 0.7152, 0.0722));
        float far = smoothstep(40.0, 600.0, dist);
        // The photo's low sky is a dull grey haze: reflections of it (wave faces at grazing angles) take the full blue.
        float lowSky = 1.0 - smoothstep(0.02, 0.3, reflect(toFrag, S.normal).y);
        float tint = max(uReflectTint + (1.0 - uReflectTint) * far * 0.6, lowSky);
        // Near the camera the water body shows through more (steeper view, the eye sees into the water).
        vec3 reflected = mix(totalSpecular, tinted, tint) * uReflectScale * mix(0.7, 1.0, far);
        outgoingLight = totalEmissiveRadiance + reflected;

        // Foam: whitecaps from the pinch, and white water along the hull, both soft-edged and broken into wind streaks.
        float n = foamNoise(vP0, footprint);
        float edge = 0.1 + min(2.0 * footprint, 0.15);
        float whitecap = smoothstep(0.84, 0.66, S.jacobian) * smoothstep(0.55 - edge, 0.55 + edge, n);
        float lap = smoothstep(1.75, 1.2, hull) * smoothstep(0.42 - edge, 0.6 + edge, n + 0.15 * sin(uTime * 1.2 + vP0.y * 0.8));
        float foam = clamp(max(whitecap, lap), 0.0, 1.0) * (1.0 - smoothstep(600.0, 1500.0, dist));
        vec3 foamColor = vec3(0.86, 0.9, 0.93) * (0.75 + 0.25 * max(S.normal.y, 0.0));
        outgoingLight = mix(outgoingLight + uSunlit * foam * 0.25, foamColor, foam * 0.9);

        // Aerial perspective: the sea dissolves into the photo's own horizon (per direction) over a soft band: no line.
        float haze = 1.0 - exp(-pow(dist / uHazeDistance, 1.6));
        // The last stretch ends on the photo itself so there is no line; before that, the Sky reflection blue band.
        vec3 hazeColor = mix(uSkyReflection, horizonColor(toFrag), smoothstep(0.55, 1.0, haze));
        outgoingLight = mix(softClip(outgoingLight), hazeColor, haze);
        if (hull < 1.0) discard; // the hold: after every derivative above
        #include <opaque_fragment>`,
      );
  };
  return { mat, uniforms };
}

// One ocean per page, so the material is a module singleton.
const { mat, uniforms } = oceanMaterial();

export function Ocean() {
  const quality = useExp((s) => s.quality);
  const { oceanSegments, waves, normalWaves } = PROFILES[quality];
  const geometry = useMemo(() => oceanGeometry(oceanSegments), [oceanSegments]);
  // The small sky band is enough for a horizon colour (and already cached on the adaptive profile).
  const band = useTexture(SKY_BAND.adaptive);

  useFrame(({ clock, camera }) => {
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uBand.value = band;
    uniforms.uDisplaced.value = waves;
    uniforms.uNormalWaves.value = normalWaves;
    uniforms.uSegments.value = oceanSegments;
    uniforms.uCenter.value.set(camera.position.x, camera.position.z);
  });

  return <mesh geometry={geometry} material={mat} frustumCulled={false} />;
}
