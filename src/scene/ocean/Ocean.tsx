"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, MeshStandardMaterial, PlaneGeometry, Vector2, Vector4, type BufferAttribute } from "three";
import { PROFILES } from "@/experience/quality";
import { useExp } from "@/experience/store";
import { SUN } from "../environment/Environment";
import { MAX_WAVES, WAVES } from "./waves";

/** Half-length (z) and half-beam (x) of an ellipse that fits inside the hull at the waterline, in metres. */
export const HULL_FOOTPRINT = [13, 3.4] as const;
const RADIUS = 2500; // fog hides the rim well before this
const CURVE = 5.4; // sinh remap: ~0.5 m vertex spacing at the ship (high profile), coarse at the horizon

/** Grid on the xz plane, dense in the middle where the ship and camera are. */
function oceanGeometry(segments: number) {
  const geo = new PlaneGeometry(2, 2, segments, segments).rotateX(-Math.PI / 2);
  const pos = geo.getAttribute("position") as BufferAttribute;
  const remap = (u: number) => (RADIUS * Math.sinh(CURVE * u)) / Math.sinh(CURVE);
  for (let i = 0; i < pos.count; i++) pos.setX(i, remap(pos.getX(i))).setZ(i, remap(pos.getZ(i)));
  geo.computeBoundingSphere();
  return geo;
}

// Mirrors `displace()` in waves.ts, plus the analytic normal (derivatives of the Gerstner sum).
const gerstner = /* glsl */ `
  uniform float uTime;
  uniform int uWaveCount;
  uniform vec4 uWaves[${MAX_WAVES}];  // dirX, dirZ, k, amp
  uniform vec2 uWaves2[${MAX_WAVES}]; // omega, q
  varying vec3 vWorld;
  varying float vJacobian;

  void gerstner(vec2 p0, out vec3 p, out vec3 n) {
    p = vec3(p0.x, 0.0, p0.y);
    vec3 dx = vec3(1.0, 0.0, 0.0);
    vec3 dz = vec3(0.0, 0.0, 1.0);
    for (int i = 0; i < ${MAX_WAVES}; i++) {
      if (i >= uWaveCount) break;
      vec2 d = uWaves[i].xy;
      float k = uWaves[i].z, a = uWaves[i].w, q = uWaves2[i].y;
      float th = k * dot(d, p0) - uWaves2[i].x * uTime;
      float c = cos(th), s = sin(th);
      p += vec3(q * a * d.x * c, a * s, q * a * d.y * c);
      float qak = q * a * k, ak = a * k;
      dx += vec3(-qak * d.x * d.x * s, ak * d.x * c, -qak * d.x * d.y * s);
      dz += vec3(-qak * d.x * d.y * s, ak * d.y * c, -qak * d.y * d.y * s);
    }
    n = normalize(cross(dz, dx));
    // < 1 where horizontal displacement squeezes the surface together: the sharp crests that break into foam.
    vJacobian = dx.x * dz.z - dx.z * dz.x;
  }
`;

const color = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec2 uHull;
  uniform vec3 uSunDir;
  varying vec3 vWorld;
  varying float vJacobian;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float foamNoise(vec2 p) {
    return vnoise(p * 0.45 + uTime * 0.04) * 0.55 + vnoise(p * 1.7 - uTime * 0.07) * 0.3 + vnoise(p * 5.3) * 0.15;
  }

  // Sub-metre ripples, normal only: too fine for the vertex grid, faded out with distance to avoid shimmer.
  vec3 ripples(vec2 p) {
    vec3 dn = vec3(0.0);
    vec4 L = vec4(2.7, 1.9, 1.3, 0.9);
    vec2 D[4] = vec2[4](vec2(0.96, 0.28), vec2(0.42, -0.91), vec2(-0.57, 0.82), vec2(0.71, 0.7));
    for (int i = 0; i < 4; i++) {
      float k = 6.2832 / L[i];
      float th = k * dot(D[i], p) + float(i) * 1.7 - sqrt(9.81 * k) * uTime;
      dn.xz -= 0.022 * D[i] * cos(th);
    }
    return dn;
  }
`;

function oceanMaterial() {
  const uniforms = {
    uTime: { value: 0 },
    uWaveCount: { value: MAX_WAVES },
    uWaves: { value: WAVES.map((w) => new Vector4(w.dirX, w.dirZ, w.k, w.amp)) },
    uWaves2: { value: WAVES.map((w) => new Vector2(w.omega, w.q)) },
    uDeep: { value: new Color("#021d40") }, // sapphire body of the water; troughs go darker still
    uShallow: { value: new Color("#1a9aa0") }, // turquoise, only where crests are thin and backlit by the sun
    uHull: { value: new Vector2(HULL_FOOTPRINT[0], HULL_FOOTPRINT[1]) },
    uSunDir: { value: SUN.clone() },
  };
  // Standard PBR keeps sun specular, HDRI reflection (with Fresnel), fog and tone mapping; only shape and tint are custom.
  const mat = new MeshStandardMaterial({ roughness: 0.2, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${gerstner}`)
      .replace(
        "#include <beginnormal_vertex>",
        "vec3 gP, gN;\ngerstner(position.xz, gP, gN);\nvec3 objectNormal = gN;",
      )
      .replace("#include <begin_vertex>", "vec3 transformed = gP;\nvWorld = gP;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${color}`)
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        // The ship never moves horizontally, so a fixed ellipse inside its waterline keeps water out of the hold.
        float hull = dot(vWorld.xz / uHull.yx, vWorld.xz / uHull.yx);
        if (hull < 1.0) discard;
        float near = 1.0 - smoothstep(25.0, 180.0, length(vViewPosition));
        normal = normalize(normal + mat3(viewMatrix) * ripples(vWorld.xz) * near);

        // Body: sapphire, darker in troughs. Turquoise only on high crests the sun shines through towards the camera.
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float trough = smoothstep(0.4, -0.7, vWorld.y);
        float backlit = pow(max(dot(-viewDir.xz, uSunDir.xz) * 0.5 + 0.5, 0.0), 3.0);
        float thinCrest = smoothstep(0.35, 1.0, vWorld.y) * backlit;
        diffuseColor.rgb = mix(uDeep * mix(1.0, 0.55, trough), uShallow, thinCrest * 0.7);

        // Foam: whitecaps where crests are squeezed, and white water lapping the hull, both broken up by noise.
        float n = foamNoise(vWorld.xz);
        float streak = vnoise(vWorld.xz * vec2(2.6, 0.9) + uTime * 0.1);
        // Close to the camera a whitecap is a large blotch; keep only a faint streak there.
        float camDist = length(vViewPosition);
        float whitecap = smoothstep(0.79, 0.66, vJacobian) * smoothstep(0.45, 0.75, n * 0.6 + streak * 0.4)
          * mix(0.15, 1.0, smoothstep(45.0, 150.0, camDist));
        // The hull's real waterline sits at ellipse value ≈ 1.3 (stern) to 1.55 (sides); the band hugs it.
        float hullBand = smoothstep(1.9, 1.3, hull) * smoothstep(0.3, 0.65, n + 0.25 * sin(uTime * 1.3 + vWorld.z));
        float foam = clamp(max(whitecap, hullBand), 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 0.97), foam);
        roughnessFactor = mix(roughnessFactor, 0.9, foam);`,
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

  useFrame(({ clock }) => {
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uWaveCount.value = waves;
  });

  return <mesh geometry={geometry} material={mat} frustumCulled={false} />;
}
