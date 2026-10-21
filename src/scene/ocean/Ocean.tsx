"use client";

import { useEffect, useMemo } from "react";
import { useTexture } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix3,
  Matrix4,
  MeshPhysicalMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
  type Texture,
} from "three";
import { PROFILES } from "@/experience/quality";
import { useExp } from "@/experience/store";
import { SUN } from "../environment/Environment";
import { BAND_DEG, SKY_BAND, SKY_YAW } from "../environment/sky";
import { OceanFFT, oceanSim } from "./fft";
import { HULL_SAMPLES, HULL_Z, hullProfile } from "./hull";
import { CASCADES, FFT_SIZE } from "./spectrum";
import { MAX_WAVES, WAVES, WIND_DEG } from "./waves";

const RADIUS = 40000; // past the visible horizon from any camera height used (12.4 km at 12 m); haze hides the far rings
const INNER = 0.3; // first ring radius, metres

// Owner-approved palette (sRGB display colours; THREE.Color converts them to linear).
export const OCEAN_PALETTE = {
  deep: "#123D69", // water body / absorption: troughs, faces turned towards the viewer, steep downward views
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

// Both stages. The surface comes from the FFT textures (USE_FFT) or the Gerstner sum (waves.ts, longest first);
// everything after `surface()` is shared, so both paths look like the same sea.
const common = /* glsl */ `
  uniform float uTime;
  uniform vec2 uCenter;               // camera xz: the grid follows it
  uniform float uSegments;
  varying vec2 vP0;                   // undisplaced world xz

  float gridSpacing(vec2 p0) { return max(0.06, length(p0 - uCenter) * 6.2832 / uSegments); }

  #ifdef USE_FFT
    uniform sampler2D uDisp0, uDisp1, uDisp2;   // xyz displacement, w foam
    uniform sampler2D uSlope0, uSlope1, uSlope2; // xy slope, zw slope²
    uniform vec3 uSizes;
    // Vertex displacement band-limited to the grid: the mip level whose texel matches the vertex spacing.
    vec3 dispLod(sampler2D t, vec2 p0, float size, float spacing) {
      return textureLod(t, p0 / size, max(0.0, log2(spacing * ${FFT_SIZE}.0 / size))).xyz;
    }
    vec3 displaced(vec2 p0, float spacing) {
      return vec3(p0.x, 0.0, p0.y) + dispLod(uDisp0, p0, uSizes.x, spacing) + dispLod(uDisp1, p0, uSizes.y, spacing)
        + dispLod(uDisp2, p0, uSizes.z, spacing);
    }
  #else
    uniform int uDisplaced;             // waves that move vertices (and buoyancy)
    uniform int uNormalWaves;           // waves in the per-pixel normal
    uniform vec4 uWaves[${MAX_WAVES}];  // dirX, dirZ, k, amp
    uniform vec3 uWaves2[${MAX_WAVES}]; // omega, q, phase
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
  #endif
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
  uniform sampler2D uHullProfile;
  uniform vec2 uHullZ;
  uniform vec3 uSunDir;
  uniform vec2 uWind;
  uniform float uReflectTint, uHazeDistance;
  varying vec3 vWorld;

  // variance: slope variance the pixel cannot resolve (becomes roughness); foam: 0–1 whitecap coverage.
  struct Surface { vec3 normal; float variance; float foam; float height; };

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

  #ifdef USE_FFT
    // Hardware mip + anisotropic filtering of slope and slope² gives the mean normal and the variance the pixel
    // footprint averages over (LEAN-style): the actual normal variance, so only the far band turns rougher.
    Surface surface(vec2 p0, float vertexSpacing, float footprint) {
      vec4 s0 = texture(uSlope0, p0 / uSizes.x), s1 = texture(uSlope1, p0 / uSizes.y), s2 = texture(uSlope2, p0 / uSizes.z);
      vec4 d0 = texture(uDisp0, p0 / uSizes.x), d1 = texture(uDisp1, p0 / uSizes.y), d2 = texture(uDisp2, p0 / uSizes.z);
      vec2 s = s0.xy + s1.xy + s2.xy;
      vec2 v = max(s0.zw - s0.xy * s0.xy, 0.0) + max(s1.zw - s1.xy * s1.xy, 0.0) + max(s2.zw - s2.xy * s2.xy, 0.0);
      Surface o;
      o.normal = normalize(vec3(-s.x, 1.0, -s.y));
      o.variance = v.x + v.y;
      o.foam = clamp(d0.w + d1.w, 0.0, 1.0);
      o.height = d0.y + d1.y + d2.y;
      return o;
    }
  #else
    // Analytic Gerstner normal from every wave the pixel can resolve; the slope variance of waves filtered out is
    // returned as variance, so far water gets smoothly rougher instead of sparkling or streaking.
    Surface surface(vec2 p0, float vertexSpacing, float footprint) {
      vec3 dx = vec3(1.0, 0.0, 0.0), dz = vec3(0.0, 0.0, 1.0);
      float lost = 0.0, height = 0.0;
      for (int i = 0; i < ${MAX_WAVES}; i++) {
        if (i >= uNormalWaves) break;
        float k = uWaves[i].z, a0 = uWaves[i].w;
        float f = bandLimit(k, footprint);
        if (i < uDisplaced) f *= bandLimit(k, vertexSpacing); // shading matches the silhouette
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
      o.variance = lost;
      float jacobian = dx.x * dz.z - dx.z * dz.x; // < 1 where crests pinch
      o.foam = smoothstep(0.84, 0.66, jacobian);
      o.height = height;
      return o;
    }
  #endif

  // Signed distance (m, ship-local xz) to the hull at the waterline: < 0 inside the hull.
  float hullDistance(vec2 p) {
    float u = (p.y - uHullZ.x) / (uHullZ.y - uHullZ.x) * ${HULL_SAMPLES}.0 - 0.5;
    int i0 = int(clamp(floor(u), 0.0, ${HULL_SAMPLES - 1}.0)), i1 = min(i0 + 1, ${HULL_SAMPLES - 1});
    float hw = mix(texelFetch(uHullProfile, ivec2(i0, 0), 0).r, texelFetch(uHullProfile, ivec2(i1, 0), 0).r, clamp(u - float(i0), 0.0, 1.0));
    return hw > 0.0 ? abs(p.x) - hw : 1e3;
  }

  // The photographed sky just above the horizon in this view direction: what the far sea dissolves into.
  vec3 horizonColor(vec3 dir) {
    vec3 d = uSkyRot * normalize(vec3(dir.x, 0.0, dir.z));
    vec2 uv = vec2(atan(d.z, d.x) / 6.28318530718 + 0.5, (radians(0.6) - uBandRange.x) / (uBandRange.y - uBandRange.x));
    return texture2D(uBand, uv).rgb; // sRGB texture: the sampler decodes to linear
  }
  vec3 softClip(vec3 x) { return mix(x, 0.8 + 0.2 * (1.0 - exp(-(x - 0.8) / 0.2)), step(0.8, x)); }

  // Cheap hull reflection hint: does the reflected ray pass through an ellipsoid wrapping the hull? Soft-edged by
  // closest approach, distorted for free by the wave normals. No second render of the ship.
  float hullReflection(vec3 p, vec3 r) {
    vec3 radii = vec3(4.4, 4.2, 16.5);
    vec3 o = (p - vec3(0.0, 1.2, 0.0)) / radii, d = r / radii;
    float t = -dot(o, d) / dot(d, d);
    if (t <= 0.0) return 0.0;
    return 1.0 - smoothstep(0.75, 1.05, length(o + d * t));
  }
`;

type Uniforms = Record<string, { value: unknown }>;

function oceanMaterial(fft: boolean, uniforms: Uniforms) {
  // Physical PBR for the reflections: ior 1.333 gives Schlick Fresnel with F0 = 0.02, GGX sun specular from the light
  // aligned with the photo's sun, and roughness-correct PMREM sampling of the photographed sky. Diffuse is off (water
  // scatters from its body, added below as emission weighted by 1 − F). Not tone-mapped, like the sky photo it meets at
  // the horizon, so the palette's display colours are reachable; highlights get a soft clip instead.
  const mat = new MeshPhysicalMaterial({ color: 0x000000, ior: 1.333, roughness: 0.04, metalness: 0 });
  mat.toneMapped = false;
  mat.fog = false; // the aerial-perspective haze below replaces scene fog
  if (fft) mat.defines = { USE_FFT: "" };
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
        // GGX: alpha² = alpha₀² + unresolved slope variance (both axes), crisp near the camera, rougher only far out.
        roughnessFactor = clamp(sqrt(sqrt(pow2(pow2(roughnessFactor)) + S.variance)), 0.075, 0.6); // 0.075 floor: magnified 128² slopes would give blocky glints`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        normal = normalize(mat3(viewMatrix) * S.normal);`,
      )
      .replace(
        "#include <lights_fragment_maps>",
        /* glsl */ `// A reflection ray aimed below the horizon would, on a real sea, hit the next wave and see near-horizon sky:
        // bend the normal so the sampled reflection never dips below ~2° (sky lookup only; geometry and sun glint unchanged).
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
        float hullD = hullDistance(vWorld.xz);
        // Body: Deep water in troughs, on wave faces turned towards the viewer (they show the water, not the sky) and
        // looking steeply down near the ship; Main ocean elsewhere.
        float flatNdotV = clamp(-toFrag.y, 0.0, 1.0);
        float face = smoothstep(0.0, 0.18, NdotV - flatNdotV);
        float down = smoothstep(0.05, 0.35, -toFrag.y) * (1.0 - smoothstep(80.0, 320.0, dist));
        float trough = smoothstep(0.05, -0.5, S.height);
        // Face contrast fades with distance: far away the faces are sub-pixel and the sea settles on Main ocean.
        float faceFade = 1.0 - smoothstep(60.0, 450.0, dist);
        vec3 body = mix(uMain, uDeep, clamp(max(down, trough * 0.85) * mix(0.5, 1.0, faceFade) + face * 0.7 * faceFade, 0.0, 1.0));
        // Hull contact: the water darkens beside the hull (its shadow and the sky it blocks).
        float contact = 1.0 - smoothstep(0.0, 1.8, hullD);
        body *= 1.0 - 0.55 * contact;
        // Subsurface Sunlit water: thin crests lit from behind (looking towards the sun through them), and around foam.
        float backlit = pow(clamp(dot(toFrag.xz, uSunDir.xz) / max(length(toFrag.xz) * length(uSunDir.xz), 1e-3), 0.0, 1.0), 2.0);
        float crest = smoothstep(0.05, 0.45, S.height) * clamp(S.foam * 2.0 + 0.35, 0.0, 1.0);
        totalEmissiveRadiance = body * (1.0 - fresnel) + uSunlit * crest * backlit * 0.8;`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        // Full-strength reflections, hue steered towards the Sky reflection colour at equal brightness (fully for the
        // photo's grey low sky, which otherwise paints dull streaks on grazing wave faces).
        vec3 reflDir = reflect(toFrag, S.normal);
        float lum = dot(totalSpecular, vec3(0.2126, 0.7152, 0.0722));
        vec3 tinted = uSkyReflection * lum / dot(uSkyReflection, vec3(0.2126, 0.7152, 0.0722));
        float lowSky = 1.0 - smoothstep(0.02, 0.3, reflDir.y);
        vec3 reflected = mix(totalSpecular, tinted, max(uReflectTint, lowSky));
        // The hull blocks the sky it stands in front of, and shows as a dark, wave-distorted reflection.
        reflected *= mix(1.0, 0.25, max(contact * 0.6, hullReflection(vWorld, reflDir) * 0.85));
        outgoingLight = totalEmissiveRadiance + reflected;

        // Foam: whitecaps (persistent on the FFT path), soft-edged and broken into wind streaks.
        // Foam noise only where foam can appear (most of the sea has none): 3 noise octaves per pixel are not free.
        float n = (S.foam > 0.003 || hullD < 0.4) ? foamNoise(vP0, footprint) : 0.0;
        float edge = 0.1 + min(2.0 * footprint, 0.15);
        float whitecap = S.foam * smoothstep(0.5 - edge, 0.5 + edge, n * 0.7 + S.foam * 0.5);
        // At the hull: one thin bright line exactly at the waterline (lapping slightly), not floating patches.
        float lap = 0.06 + 0.05 * n + 0.03 * sin(uTime * 1.7 + vP0.y * 0.9);
        float waterline = (1.0 - smoothstep(lap * 0.5, lap + 0.04 + footprint, hullD)) * step(-0.05, hullD);
        float foam = clamp(max(whitecap, waterline * 0.75 * smoothstep(0.2, 0.55, n)), 0.0, 1.0) * (1.0 - smoothstep(600.0, 1500.0, dist));
        vec3 foamColor = vec3(0.86, 0.9, 0.93) * (0.75 + 0.25 * max(S.normal.y, 0.0));
        outgoingLight = mix(outgoingLight + uSunlit * whitecap * 0.25, foamColor, foam * 0.9);

        // Aerial perspective: a soft Sky reflection band that settles on the photo's own horizon (as the sky dome
        // below the horizon does), so neither a line nor a seam is left where the sea meets the sky.
        float haze = 1.0 - exp(-pow(dist / uHazeDistance, 1.4));
        vec3 hazeColor = mix(uSkyReflection, horizonColor(toFrag), smoothstep(0.3, 0.95, haze));
        outgoingLight = mix(softClip(outgoingLight), hazeColor, haze);
        if (hullD < -0.05) discard; // inside the hull (the hold): after every derivative above
        #include <opaque_fragment>`,
      );
  };
  return mat;
}

const lin = (hex: string) => new Color(hex); // ColorManagement: sRGB hex → linear working space
const uniforms = {
  uTime: { value: 0 },
  uCenter: { value: new Vector2() },
  uSegments: { value: 384 },
  // Gerstner path
  uDisplaced: { value: 16 },
  uNormalWaves: { value: MAX_WAVES },
  uWaves: { value: WAVES.map((w) => new Vector4(w.dirX, w.dirZ, w.k, w.amp)) },
  uWaves2: { value: WAVES.map((w) => new Vector3(w.omega, w.q, w.phase)) },
  // FFT path (textures set each frame by the simulation)
  uSizes: { value: new Vector3(...CASCADES) },
  uDisp0: { value: null as Texture | null },
  uDisp1: { value: null as Texture | null },
  uDisp2: { value: null as Texture | null },
  uSlope0: { value: null as Texture | null },
  uSlope1: { value: null as Texture | null },
  uSlope2: { value: null as Texture | null },
  // Shared shading
  uDeep: { value: lin(OCEAN_PALETTE.deep) },
  uMain: { value: lin(OCEAN_PALETTE.main) },
  uSunlit: { value: lin(OCEAN_PALETTE.sunlit) },
  uSkyReflection: { value: lin(OCEAN_PALETTE.skyReflection) },
  uBand: { value: null as Texture | null },
  uSkyRot: { value: new Matrix3().setFromMatrix4(new Matrix4().makeRotationY(SKY_YAW)).transpose() },
  uBandRange: { value: new Vector2((BAND_DEG.bottom * Math.PI) / 180, (BAND_DEG.top * Math.PI) / 180) },
  uHullProfile: { value: hullProfile },
  uHullZ: { value: new Vector2(...HULL_Z) },
  uSunDir: { value: SUN.clone() },
  uWind: { value: new Vector2(Math.cos((WIND_DEG * Math.PI) / 180), Math.sin((WIND_DEG * Math.PI) / 180)) },
  uReflectTint: { value: 0.65 },
  uHazeDistance: { value: 1700 },
};
const simClock = { acc: 1 };
// One ocean per page; one material per path (different programs, shared uniforms).
const materials = { fft: oceanMaterial(true, uniforms), gerstner: oceanMaterial(false, uniforms) };

export function Ocean() {
  const gl = useThree((s) => s.gl);
  const quality = useExp((s) => s.quality);
  const { oceanSegments, waves, normalWaves, fft: wantFFT } = PROFILES[quality];
  const geometry = useMemo(() => oceanGeometry(oceanSegments), [oceanSegments]);
  // The small sky band is enough for a horizon colour (and already cached on the adaptive profile).
  // Same cached texture as the adaptive sky backdrop, so the colour space must agree with it (sRGB, decoded on sampling).
  const band = useTexture(SKY_BAND.adaptive, (t) => {
    t.colorSpace = SRGBColorSpace;
    t.wrapS = RepeatWrapping;
  });
  const useFFT = wantFFT && OceanFFT.supported(gl);

  useEffect(() => {
    if (!useFFT) return;
    // 2× anisotropy: the six sea textures at the helm's grazing angles made higher settings measurably slower.
    const sim = new OceanFFT(Math.min(2, gl.capabilities.getMaxAnisotropy()));
    oceanSim.current = sim;
    return () => {
      oceanSim.current = null;
      sim.dispose();
    };
  }, [gl, useFFT]);

  // Before the main render (negative priority keeps R3F's automatic rendering).
  useFrame(({ clock, camera }, dt) => {
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uDisplaced.value = waves;
    uniforms.uNormalWaves.value = normalWaves;
    uniforms.uSegments.value = oceanSegments;
    uniforms.uCenter.value.set(camera.position.x, camera.position.z);
    uniforms.uBand.value = band;
    const sim = oceanSim.current;
    if (sim) {
      // The sea is simulated at 30 Hz (every other frame at 60 fps): slow swells hide the step; it halves the FFT cost.
      simClock.acc += dt;
      if (simClock.acc >= 1 / 31) {
        sim.update(gl, clock.elapsedTime, simClock.acc);
        simClock.acc = 0;
      }
      sim.displacement.forEach((t, c) => (uniforms[`uDisp${c}` as "uDisp0"].value = t));
      sim.slopes.forEach((t, c) => (uniforms[`uSlope${c}` as "uSlope0"].value = t));
    }
  }, -1);

  return (
    <mesh geometry={geometry} material={useFFT ? materials.fft : materials.gerstner} frustumCulled={false} />
  );
}
