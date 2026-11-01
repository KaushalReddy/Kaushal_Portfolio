"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTexture } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix3,
  MathUtils,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  PlaneGeometry,
  Scene,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
  type Texture,
} from "three";
import type { OceanModel } from "@/experience/quality";
import { profileOf, useExp } from "@/experience/store";
import { SUN } from "../environment/Environment";
import { BAND_DEG, SKY_BAND, SKY_YAW } from "../environment/sky";
import { DRAFT } from "../ship/buoyancy";
import { voyage } from "@/experience/route";
import { shipPlace, shipPose } from "../ship/Ship";
import { wake } from "../ship/Wake";
import { shore } from "../ports/shore";
import { bakeDetail } from "./detail";
import { OceanFFT, ZERO_TEXTURE, oceanSim } from "./fft";
import { HULL_SAMPLES, HULL_Z, hullExtent, hullProfile } from "./hull";
import { CASCADES, FFT_SIZE } from "./spectrum";
import { MAX_WAVES, SWELL, WAVES, WIND_DEG } from "./waves";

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

  uniform vec4 uSwell;                // dirX, dirZ, k, amp
  uniform float uSwellOmega;

  float gridSpacing(vec2 p0) { return max(0.06, length(p0 - uCenter) * 6.2832 / uSegments); }
  // Long-period swell shared with buoyancy (waves.ts SWELL): height, ∂h/∂x, ∂h/∂z.
  vec3 swell(vec2 p0) {
    float th = uSwell.z * dot(uSwell.xy, p0) - uSwellOmega * uTime;
    return vec3(uSwell.w * sin(th), uSwell.w * uSwell.z * cos(th) * uSwell.xy);
  }

  #ifdef USE_FFT
    uniform sampler2D uDisp0, uDisp1, uDisp2;   // xyz displacement, w foam
    uniform sampler2D uSlope0, uSlope1, uSlope2; // xy slope, zw slope²
    uniform vec3 uSizes;
    uniform float uFftSize;
    // Vertex displacement band-limited to the grid: the mip level whose texel matches the vertex spacing.
    vec3 dispLod(sampler2D t, vec2 p0, float size, float spacing) {
      return textureLod(t, p0 / size, max(0.0, log2(spacing * uFftSize / size))).xyz;
    }
    vec3 displaced(vec2 p0, float spacing) {
      return vec3(p0.x, swell(p0).x, p0.y) + dispLod(uDisp0, p0, uSizes.x, spacing)
        + dispLod(uDisp1, p0, uSizes.y, spacing) + dispLod(uDisp2, p0, uSizes.z, spacing);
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
      p.y += swell(p0).x;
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
  uniform vec2 uHullExtent;
  uniform vec3 uSunDir;
  uniform vec2 uWind;
  uniform float uReflectTint, uHazeDistance, uShipLevel;
  uniform vec4 uShipPlace; // world x, z of the ship and cos, sin of its heading (it sails: ship/Ship.tsx shipPlace)
  uniform sampler2D uWake; // the ship's wake, drawn top-down round the ship (ship/Wake.tsx)
  uniform vec3 uWakeArea; // its centre x, z and size (m)
  uniform float uWakeOn, uShipSpeed; // read the wake at all; the ship's speed (m/s) for the bow wave
  uniform sampler2D uShore; // the archipelago's seabed from above (ports/shore.ts)
  uniform vec4 uShoreFrame, uShoreArea; // its frame (origin x, z, cos, sin) and area (min x, min z, size, baked)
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
      vec3 sw = swell(p0);
      vec2 s = s0.xy + s1.xy + s2.xy + sw.yz;
      vec2 v = max(s0.zw - s0.xy * s0.xy, 0.0) + max(s1.zw - s1.xy * s1.xy, 0.0) + max(s2.zw - s2.xy * s2.xy, 0.0);
      Surface o;
      o.normal = normalize(vec3(-s.x, 1.0, -s.y));
      o.variance = v.x + v.y;
      o.foam = clamp(d0.w + d1.w, 0.0, 1.0);
      o.height = d0.y + d1.y + d2.y + sw.x;
      return o;
    }
  #else
    // Long waves analytically (Gerstner, the same set that moves vertices and the ship). Shorter waves come from the
    // FFT spectrum's own detail cascades, baked once into tiling slope textures (detail.ts) and sampled twice each,
    // scrolled and rotated differently, so the chop matches the FFT sea without a visible repeat.
    uniform sampler2D uDetail1, uDetail2;
    uniform vec4 uDetailInfo;             // tile sizes (2), slope scales (2)
    vec4 detailSample(sampler2D t, vec2 uv, mat2 rot, float scale) {
      vec4 d = texture(t, uv);
      vec2 s = (d.xy * 2.0 - 1.0) * scale;
      return vec4(rot * s, max(d.zw * scale * scale - s * s, 0.0)); // slope, unresolved variance per axis
    }
    vec4 detail(sampler2D t, vec2 p0, float size, float scale, float speed) {
      const mat2 R = mat2(0.6, 0.8, -0.8, 0.6); // ~53°: the two copies never line up
      vec2 drift = uWind * uTime * speed;
      vec4 a = detailSample(t, (p0 - drift) / size, mat2(1.0), scale);
      vec4 b = detailSample(t, (R * p0 + vec2(drift.y, -drift.x) * 0.7) / (size * 1.37), transpose(R), scale);
      // Sum two independent copies scaled by 1/√2: same slope variance as one, no visible tile.
      return vec4((a.xy + b.xy) * 0.7071, (a.zw + b.zw) * 0.5);
    }
    Surface surface(vec2 p0, float vertexSpacing, float footprint) {
      vec3 dx = vec3(1.0, 0.0, 0.0), dz = vec3(0.0, 0.0, 1.0);
      float lost = 0.0, height = 0.0;
      for (int i = 0; i < ${MAX_WAVES}; i++) {
        if (i >= uNormalWaves) break;
        float k = uWaves[i].z, a0 = uWaves[i].w;
        float f = bandLimit(k, footprint);
        if (i < uDisplaced) f *= bandLimit(k, vertexSpacing); // shading matches the silhouette
        lost += (1.0 - f * f) * 0.5 * (k * a0) * (k * a0);
        if (f <= 0.0) continue;
        vec2 d = uWaves[i].xy;
        float a = a0 * f, q = uWaves2[i].y;
        float th = k * dot(d, p0) - uWaves2[i].x * uTime + uWaves2[i].z;
        float c = cos(th), s = sin(th);
        float qak = q * a * k, ak = a * k;
        dx += vec3(-qak * d.x * d.x * s, ak * d.x * c, -qak * d.x * d.y * s);
        dz += vec3(-qak * d.x * d.y * s, ak * d.y * c, -qak * d.y * d.y * s);
        if (i < uDisplaced) height += a * s;
      }
      vec3 n = normalize(cross(dz, dx));
      vec3 sw = swell(p0);
      vec4 d1 = detail(uDetail1, p0, uDetailInfo.x, uDetailInfo.z, 1.1);
      vec4 d2 = detail(uDetail2, p0, uDetailInfo.y, uDetailInfo.w, 0.45);
      vec2 slope = -n.xz / n.y + sw.yz + d1.xy + d2.xy;
      Surface o;
      o.normal = normalize(vec3(-slope.x, 1.0, -slope.y));
      o.variance = lost + d1.z + d1.w + d2.z + d2.w;
      float jacobian = dx.x * dz.z - dx.z * dz.x; // < 1 where crests pinch
      o.foam = smoothstep(0.76, 0.62, jacobian); // matches the FFT path's sparse caps
      o.height = height + sw.x;
      return o;
    }
  #endif

  // Signed distance (m, ship-local xz) to the hull's waterline outline: < 0 inside the hull. Beyond the transom and
  // the stem it measures to the hull's end, so the water astern and ahead is near the hull too.
  vec2 shipLocal(vec2 w) {
    vec2 d = w - uShipPlace.xy;
    return vec2(d.x * uShipPlace.z - d.y * uShipPlace.w, d.x * uShipPlace.w + d.y * uShipPlace.z);
  }
  float hullDistance(vec2 p) {
    float zc = clamp(p.y, uHullExtent.x, uHullExtent.y);
    float u = (zc - uHullZ.x) / (uHullZ.y - uHullZ.x) * ${HULL_SAMPLES}.0 - 0.5;
    int i0 = int(clamp(floor(u), 0.0, ${HULL_SAMPLES - 1}.0)), i1 = min(i0 + 1, ${HULL_SAMPLES - 1});
    float hw = mix(texelFetch(uHullProfile, ivec2(i0, 0), 0).r, texelFetch(uHullProfile, ivec2(i1, 0), 0).r, clamp(u - float(i0), 0.0, 1.0));
    float dz = abs(p.y - zc);
    return dz > 0.0 ? length(vec2(max(abs(p.x) - hw, 0.0), dz)) : abs(p.x) - hw;
  }

  // The photographed sky just above the horizon in this view direction: what the far sea dissolves into. Averaged over
  // ±4° round (as the sky dome's horizon is): seen from high above, as over the island, the far sea fills much of the
  // screen and one texel per direction drew each cloud on the horizon down it as a vertical streak.
  vec3 horizonColor(vec3 dir) {
    vec3 d = uSkyRot * normalize(vec3(dir.x, 0.0, dir.z));
    vec2 uv = vec2(atan(d.z, d.x) / 6.28318530718 + 0.5, (radians(0.6) - uBandRange.x) / (uBandRange.y - uBandRange.x));
    vec3 c = vec3(0.0);
    for (int i = -2; i <= 2; i++) c += texture2D(uBand, uv + vec2(float(i) * 0.0056, 0.0)).rgb; // sRGB: decoded to linear
    return c / 5.0;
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

function oceanMaterial(fft: boolean, uniforms: Uniforms, fade = false) {
  // Physical PBR for the reflections: ior 1.333 gives Schlick Fresnel with F0 = 0.02, GGX sun specular from the light
  // aligned with the photo's sun, and roughness-correct PMREM sampling of the photographed sky. Diffuse is off (water
  // scatters from its body, added below as emission weighted by 1 − F). Not tone-mapped, like the sky photo it meets at
  // the horizon, so the palette's display colours are reachable; highlights get a soft clip instead.
  const mat = new MeshPhysicalMaterial({ color: 0x000000, ior: 1.333, roughness: 0.04, metalness: 0 });
  mat.toneMapped = false;
  mat.fog = false; // the aerial-perspective haze below replaces scene fog
  if (fft) mat.defines = { USE_FFT: "" };
  if (fade) {
    // Drawn over the incoming ocean while it fades out (switching ocean model never pops).
    mat.transparent = true;
    mat.depthWrite = false;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -1;
    mat.polygonOffsetUnits = -4;
  }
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
        vec2 sl = shipLocal(vWorld.xz); // the hull's own frame, wherever the ship has sailed to
        float hullD = hullDistance(sl);
        // Body: Deep water in troughs, on wave faces turned towards the viewer (they show the water, not the sky) and
        // looking steeply down near the ship; Main ocean elsewhere.
        float flatNdotV = clamp(-toFrag.y, 0.0, 1.0);
        float face = smoothstep(0.0, 0.18, NdotV - flatNdotV);
        float down = smoothstep(0.05, 0.35, -toFrag.y) * (1.0 - smoothstep(80.0, 320.0, dist));
        // Troughs darken only near the camera: farther out, troughs of the 60–80 m waves and the swell would read as
        // large dark blotches (not cloud shadows; there is no moving cloud cover to justify them).
        float trough = smoothstep(0.05, -0.5, S.height) * (1.0 - smoothstep(40.0, 160.0, dist));
        // Face contrast fades with distance: far away the faces are sub-pixel and the sea settles on Main ocean.
        float faceFade = 1.0 - smoothstep(60.0, 450.0, dist);
        vec3 body = mix(uMain, uDeep, clamp(max(down, trough * 0.85) + face * 0.7 * faceFade, 0.0, 1.0));
        // The islands' shallows: the seabed (metres, from the baked shore texture) shelving up to each beach turns the
        // water turquoise, then sandy right at the edge, following the real coastline.
        vec2 fd = vWorld.xz - uShoreFrame.xy;
        vec2 suv = (vec2(fd.x * uShoreFrame.z - fd.y * uShoreFrame.w, fd.x * uShoreFrame.w + fd.y * uShoreFrame.z) - uShoreArea.xy) / uShoreArea.z;
        float onShore = uShoreArea.w * step(0.0, min(suv.x, suv.y)) * step(max(suv.x, suv.y), 1.0);
        float seabed = onShore > 0.0 ? texture2D(uShore, suv).r * 12.0 - 10.0 : -20.0;
        // Subtle and broken up (owner, 2026-10-30: no cyan rings): only the last few metres tint, unevenly.
        // The shelf shoals over ~100 m (ports/islands.ts): clear water lightening gradually and unevenly over reef and
        // sand patches, sandy only in the last metre; no uniform band.
        float patchy = 0.55 + 0.45 * vnoise(vWorld.xz * 0.03) * (0.6 + 0.4 * vnoise(vWorld.xz * 0.11));
        float shallow = smoothstep(-10.0, -1.0, seabed) * patchy;
        vec3 clear = mix(body, uSunlit * 0.85, 0.5);
        body = mix(body, mix(clear, vec3(0.38, 0.46, 0.38), smoothstep(-1.2, -0.1, seabed)), shallow * shallow * 0.5);
        // Hull contact: the water darkens beside the hull (its shadow and the sky it blocks), most under the overhanging
        // stern and bow; a gradual falloff, not a decal edge.
        float hullEnd = smoothstep(7.0, 15.0, abs(sl.y - 0.5));
        float contact = pow(1.0 - smoothstep(0.0, 2.2 + 2.0 * hullEnd, hullD), 1.6);
        body *= 1.0 - (0.6 + 0.25 * hullEnd) * contact;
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
        float hullRefl = hullReflection(vec3(sl.x, vWorld.y, sl.y), vec3(shipLocal(reflDir.xz + uShipPlace.xy), reflDir.y).xzy);
        reflected *= mix(1.0, 0.12, max(contact * 0.75, hullRefl * 0.9));
        // The hull's reflection carries a little of its warm wood, so it reads as a reflection, not a shadow.
        reflected += vec3(0.035, 0.022, 0.012) * hullRefl * (1.0 - contact * 0.5);
        outgoingLight = totalEmissiveRadiance + reflected;

        // Foam: whitecaps (persistent on the FFT path), soft-edged and broken into wind streaks.
        // Foam noise only where foam can appear (most of the sea has none): 3 noise octaves per pixel are not free.
        vec2 wakeUv = (vWorld.xz - uWakeArea.xy) / uWakeArea.z + 0.5;
        float wakeIn = uWakeOn * step(0.0, min(wakeUv.x, wakeUv.y)) * step(max(wakeUv.x, wakeUv.y), 1.0);
        vec2 wakeTex = wakeIn > 0.0 ? texture2D(uWake, wakeUv).rg : vec2(0.0);
        float wake = wakeTex.r, bowArms = wakeTex.g;
        bool inWake = wake > 0.01 || bowArms > 0.01;
        float n = (S.foam > 0.003 || hullD < 1.2 || inWake || seabed > -2.2) ? foamNoise(vP0, footprint) : 0.0;
        float edge = 0.1 + min(2.0 * footprint, 0.15);
        float whitecap = S.foam * smoothstep(0.5 - edge, 0.5 + edge, n * 0.7 + S.foam * 0.5);
        // At the hull: foam only where a wave rides up the hull (water above the level the ship floats at), stronger
        // at bow and stern, so it pulses with the waves and breaks up; partly transparent, soft noisy edge. No outline.
        float ride = smoothstep(-0.02, 0.3, S.height - uShipLevel);
        // Patches along the hull that drift and change over time: even a swell crest along the whole side breaks up.
        float patches = smoothstep(0.38, 0.72, vnoise(vec2(sl.y * 0.55 + uTime * 0.35, sl.x * 0.4 - uTime * 0.25)));
        // Under way, a bow wave: the water heaps up white at the stem and along the bow, more the faster she sails.
        float bowWave = smoothstep(1.0, 7.0, uShipSpeed) * smoothstep(6.0, 13.0, sl.y);
        float push = clamp(ride * 0.9 + hullEnd * 0.45 + bowWave * 0.8, 0.0, 1.0) * smoothstep(0.3, 0.75, n + 0.25 * ride + 0.3 * bowWave) * max(patches, bowWave);
        float reach = 0.12 + 0.55 * push + 0.35 * hullEnd * ride;
        float waterline = push * (1.0 - smoothstep(reach * (0.35 + 0.4 * n), reach + footprint, hullD)) * step(-0.05, hullD);
        // The wake. Lace: ridged noise (thin bright veins between dark cells) drifting slowly, as foam breaks up into a
        // web of streaks rather than blobs. The domain is warped and each octave rotated, so the veins never line up
        // with the noise lattice (owner, 2026-10-28: the unwarped lace read as square tiles); the finer octave drops out
        // below the pixel footprint.
        float lace = 0.0;
        if (inWake) {
          float fine = smoothstep(1.5, 4.0, 1.0 / (4.2 * footprint));
          vec2 w = vP0 * 1.1;
          w += 1.6 * vec2(vnoise(w * 0.37 + 7.0), vnoise(w * 0.37 - 3.0)) - 0.8;
          const mat2 TURN = mat2(0.8, -0.6, 0.6, 0.8);
          float r1 = 1.0 - abs(2.0 * vnoise(TURN * w + vec2(3.1, uTime * 0.12)) - 1.0);
          float r2 = 1.0 - abs(2.0 * vnoise(TURN * TURN * w * 2.9 - vec2(uTime * 0.2, 1.7)) - 1.0);
          lace = r1 * r1 * mix(0.75, r2, fine);
        }
        // Churn: solid white off the transom, opening astern into lace over paler, aerated (turquoise) water,
        float wakeFoam = wake * smoothstep(1.1 - wake * 0.9, 1.35 - wake * 0.8, lace + n * 0.35);
        // mottled by the noise, so its edge melts into the sea instead of a band.
        outgoingLight = mix(outgoingLight, uSunlit * 0.8 + vec3(0.03), wake * wake * (0.12 + 0.3 * n));
        // The bow waves: thin broken white crests along the arms, with a faint lift of the water under them.
        float armFoam = bowArms * smoothstep(0.45, 0.8, lace * 0.8 + n * 0.4);
        outgoingLight += uSunlit * bowArms * 0.08;
        // Surf where the sea meets a beach: a broken band that washes in and out with the swell.
        float wash = 0.5 + 0.5 * sin(uTime * 0.9 + seabed * 2.4 + n * 3.0);
        float surf = smoothstep(-2.2, -0.4, seabed) * smoothstep(0.35, 0.75, n * 0.8 + wash * 0.45);
        float foam = clamp(max(max(whitecap, waterline * 0.55), max(max(wakeFoam * 0.85, armFoam * 0.7), surf * 0.75)), 0.0, 1.0) * (1.0 - smoothstep(600.0, 1500.0, dist));
        vec3 foamColor = vec3(0.86, 0.9, 0.93) * (0.75 + 0.25 * max(S.normal.y, 0.0));
        outgoingLight = mix(outgoingLight + uSunlit * whitecap * 0.25, foamColor, foam * 0.9);

        // Aerial perspective: a soft Sky reflection band that settles on the photo's own horizon (as the sky dome
        // below the horizon does), so neither a line nor a seam is left where the sea meets the sky.
        // Distance haze, plus an angular band: the last ~1.7° below the horizon always dissolves into the sky photo.
        float haze = max(1.0 - exp(-pow(dist / uHazeDistance, 1.4)), 1.0 - smoothstep(0.0, 0.03, -toFrag.y));
        vec3 horizon = horizonColor(toFrag);
        // The blue band is already half way to the photo's haze, so no saturated stripe sits at the horizon.
        vec3 hazeColor = mix(mix(uSkyReflection, horizon, 0.45), horizon, smoothstep(0.2, 0.9, haze));
        outgoingLight = mix(softClip(outgoingLight), hazeColor, haze);
        if (hullD < -0.05) discard; // inside the hull (the hold): after every derivative above
        #include <opaque_fragment>`,
      );
  };
  return mat;
}

// Gerstner waves longer than the FFT's first band edge (≈ 11 m) shade analytically; the baked detail covers the rest.
const LONG_WAVES = WAVES.filter((w) => (2 * Math.PI) / w.k > 11).length;
const DETAIL = [bakeDetail(1), bakeDetail(2)];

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
  uDisp0: { value: ZERO_TEXTURE as Texture },
  uDisp1: { value: ZERO_TEXTURE as Texture },
  uDisp2: { value: ZERO_TEXTURE as Texture },
  uSlope0: { value: ZERO_TEXTURE as Texture },
  uSlope1: { value: ZERO_TEXTURE as Texture },
  uSlope2: { value: ZERO_TEXTURE as Texture },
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
  uHullExtent: { value: hullExtent },
  uSunDir: { value: SUN.clone() },
  uWind: { value: new Vector2(Math.cos((WIND_DEG * Math.PI) / 180), Math.sin((WIND_DEG * Math.PI) / 180)) },
  uReflectTint: { value: 0.65 },
  uHazeDistance: { value: 1700 },
  uShipLevel: { value: 0 },
  uShipPlace: { value: new Vector4(0, 0, 1, 0) },
  uWake: { value: wake.target.texture },
  uWakeArea: { value: wake.area },
  uWakeOn: { value: 0 },
  uShore: { value: shore.texture },
  uShoreFrame: { value: shore.frame },
  uShoreArea: { value: shore.area },
  uShipSpeed: { value: 0 },
  // Swell (both paths)
  uSwell: { value: new Vector4(SWELL.dirX, SWELL.dirZ, SWELL.k, SWELL.amp) },
  uSwellOmega: { value: SWELL.omega },
  uFftSize: { value: FFT_SIZE },
  // Gerstner path: the FFT spectrum's detail cascades, baked
  uDetail1: { value: DETAIL[0].texture },
  uDetail2: { value: DETAIL[1].texture },
  uDetailInfo: { value: new Vector4(DETAIL[0].size, DETAIL[1].size, DETAIL[0].scale, DETAIL[1].scale) },
};
const simClock = { acc: 1, time: 0 };
// One ocean per page; one material per path (different programs, shared uniforms), plus fade-out copies.
const materials = {
  fft: oceanMaterial(true, uniforms),
  gerstner: oceanMaterial(false, uniforms),
  fftFade: oceanMaterial(true, uniforms, true),
  gerstnerFade: oceanMaterial(false, uniforms, true),
};
const FADE_SECONDS = 0.8;

/** Every ocean program, for precompiling before arrival (see WarmUp in Experience.tsx). */
export function oceanWarmupScene() {
  const scene = new Scene();
  const geo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (const m of Object.values(materials)) scene.add(new Mesh(geo, m));
  return scene;
}

/** What the governor overlay shows (dev only). */
export const oceanStatus = { model: "—" as string };

export function Ocean() {
  const gl = useThree((s) => s.gl);
  const profile = useExp((s) => profileOf(s));
  const { oceanSegments, waves, fftSize, fftCascades } = profile;
  const geometry = useMemo(() => oceanGeometry(oceanSegments), [oceanSegments]);
  // The small sky band is enough for a horizon colour (and already cached on the adaptive profile).
  // Same cached texture as the adaptive sky backdrop, so the colour space must agree with it (sRGB, decoded on sampling).
  const band = useTexture(SKY_BAND.adaptive, (t) => {
    t.colorSpace = SRGBColorSpace;
    t.wrapS = RepeatWrapping;
  });
  const model: OceanModel = profile.ocean === "fft" && OceanFFT.supported(gl) ? "fft" : "gerstner";

  // Ocean model switches cross-fade: the outgoing ocean is drawn over the incoming one, fading out.
  const [shown, setShown] = useState(model);
  const [fading, setFading] = useState<OceanModel | null>(null);
  const fadeStart = useRef(0);
  if (shown !== model) {
    setFading(shown);
    setShown(model);
  }
  useEffect(() => {
    if (fading) fadeStart.current = -1; // stamped on the next frame
  }, [fading]);

  // The FFT runs while it is shown or fading out; a step change of size or cascades rebuilds it in place.
  const runFFT = shown === "fft" || fading === "fft";
  const fftKey = runFFT ? `${fftSize}x${fftCascades}` : "";
  useEffect(() => {
    if (!fftKey) return;
    // 2× anisotropy: the six sea textures at the helm's grazing angles made higher settings measurably slower.
    const sim = new OceanFFT(Math.min(2, gl.capabilities.getMaxAnisotropy()), fftSize, fftCascades);
    sim.update(gl, simClock.time, 0); // valid textures before the first frame that samples them
    oceanSim.current = sim;
    return () => {
      if (oceanSim.current === sim) oceanSim.current = null;
      sim.dispose();
    };
  }, [gl, fftKey, fftSize, fftCascades]);

  // Before the main render (negative priority keeps R3F's automatic rendering).
  useFrame(({ clock, camera }, dt) => {
    simClock.time = clock.elapsedTime;
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uDisplaced.value = waves;
    uniforms.uNormalWaves.value = LONG_WAVES;
    uniforms.uSegments.value = oceanSegments;
    uniforms.uCenter.value.set(camera.position.x, camera.position.z);
    uniforms.uBand.value = band;
    uniforms.uShipLevel.value = shipPose.elements[13] + DRAFT; // the water level the hull currently floats at
    uniforms.uShipPlace.value.set(shipPlace.x, shipPlace.z, Math.cos(shipPlace.yaw), Math.sin(shipPlace.yaw));
    uniforms.uWakeOn.value = wake.on;
    uniforms.uShipSpeed.value = voyage.ground;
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
      uniforms.uFftSize.value = sim.size;
    }
    if (fading) {
      if (fadeStart.current < 0) fadeStart.current = clock.elapsedTime;
      const t = (clock.elapsedTime - fadeStart.current) / FADE_SECONDS;
      materials[`${fading}Fade`].opacity = 1 - MathUtils.smoothstep(t, 0, 1);
      if (t >= 1) setFading(null);
    }
    oceanStatus.model = fading
      ? `${fading} → ${shown}`
      : shown === "fft"
        ? `FFT ${sim?.size}² × ${sim?.cascades}`
        : "Gerstner";
  }, -1);

  return (
    <>
      <mesh geometry={geometry} material={materials[shown]} frustumCulled={false} />
      {fading && (
        <mesh
          geometry={geometry}
          material={materials[`${fading}Fade`]}
          frustumCulled={false}
          renderOrder={1}
        />
      )}
    </>
  );
}
