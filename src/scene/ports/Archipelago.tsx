"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useKTX2 } from "@react-three/drei";
import {
  Color,
  DataTexture,
  InstancedMesh,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  OrthographicCamera,
  Scene,
  WebGLRenderTarget,
  RedFormat,
  UnsignedByteType,
  LOD,
  Mesh,
  MeshStandardMaterial,
  Matrix4,
  NoColorSpace,
  PlaneGeometry,
  type ShaderMaterial,
  type BufferGeometry,
  type Material,
  type Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Texture,
  type Group,
} from "three";
import { districtToIsland, island } from "@/content/island";
import { useExp } from "@/experience/store";
import { ISLAND, islandPoint, worldToIsland } from "@/experience/archipelago";
import { bleed } from "../bleed";
import { useShipGLTF } from "../ship/gltf";
import {
  FOREST_SPECIES,
  MODEL_NAMES,
  buildProjectIsland,
  groundTones,
  type ForestSpecies,
  type ModelName,
} from "./islands";
import { impostorMaterial, type ImpostorMeta } from "./impostor";
import islandTree01 from "./trees/island_tree_01.json";
import islandTree02 from "./trees/island_tree_02.json";
import islandTree03 from "./trees/island_tree_03.json";
import treeSmall02 from "./trees/tree_small_02.json";
import firTree01a from "./trees/fir_tree_01_a.json";
import firTree01b from "./trees/fir_tree_01_b.json";
import firTree01c from "./trees/fir_tree_01_c.json";
import palmFar from "./trees/palm.json";
import sakuraFar from "./trees/sakura.json";
import broadleafFar from "./trees/broadleaf.json";
import pineFar from "./trees/pine.json";
import { heights, surface } from "./sampler";
import { bakeShore } from "./shore";

// The project island (content/island.ts; docs/PLAN.md Phase 6): one permanent island at a fixed place in the world
// (experience/archipelago.ts), always there, so the arrival simply brings it into view (no spawning, fading or
// scaling): terrain in two levels of detail, instanced trees, the downloaded models, merged architecture. Each frame
// every district's and checkpoint's label point is projected for the DOM overlay. Nothing here ever moves the ship.

export { heights, surface } from "./sampler";

/** Shared with the island overlay (ui/IslandGuide): each label's place on screen (CSS px) and whether it is in view. */
const spot = () => ({ x: 0, y: 0, front: false });
export const archipelago = {
  harbour: spot(),
  districts: island.districts.map(spot),
  checkpoints: island.districts.map((d) => d.checkpoints.map(spot)),
};

/** The ground's layers and the CC0 Poly Haven sets they are textured from (public/textures/islands/ground; ASSETS.md). */
const GROUND_SETS = {
  sand: "aerial_beach_01",
  rock: "aerial_rocks_02",
  grass: "aerial_grass_rock",
  soil: "dirt_aerial_02",
  coast: "coast_sand_rocks_02",
  floor: "forest_leaves_02",
} as const;
const GROUND_LAYERS = Object.keys(GROUND_SETS) as (keyof typeof GROUND_SETS)[];
/**
 * The layers with their own normal map. Sand's relief barely shows, and the forest floor borrows the soil's at its own
 * scale: a fragment shader may sample only 16 textures on many GPUs (Apple's among them), and with the trees' shade,
 * the far colour cache, the sky's light and the sun's shadow map this keeps the ground at 14.
 */
const RELIEF_LAYERS = ["rock", "grass", "soil", "coast"] as const;
/** Each layer's colour, then the relief layers' normal maps (KTX2). */
const GROUND_TEXTURES = [
  ...GROUND_LAYERS.map((k) => `/textures/islands/ground/${GROUND_SETS[k]}_diff.ktx2`),
  ...RELIEF_LAYERS.map((k) => `/textures/islands/ground/${GROUND_SETS[k]}_nor.ktx2`),
];
/** Each forest species' impostor views (assets-src/scripts/bake-impostor.py): its sphere and view grid. */
const TREE_META: Record<ForestSpecies, ImpostorMeta> = {
  island_tree_01: islandTree01,
  island_tree_02: islandTree02,
  island_tree_03: islandTree03,
  tree_small_02: treeSmall02,
  fir_tree_01_a: firTree01a,
  fir_tree_01_b: firTree01b,
  fir_tree_01_c: firTree01c,
};
/** A tint per species: the three Island Trees share one olive leaf texture, so each is shifted a little apart. */
const TREE_TINT: Record<ForestSpecies, Color> = {
  island_tree_01: new Color(0.78, 1.0, 0.7),
  island_tree_02: new Color(0.88, 1.0, 0.68),
  island_tree_03: new Color(0.7, 0.94, 0.68),
  tree_small_02: new Color(1, 1, 1),
  fir_tree_01_a: new Color(1, 1, 1),
  fir_tree_01_b: new Color(1, 1, 1),
  fir_tree_01_c: new Color(1, 1, 1),
};
/** The models that also have impostors, their far level of detail (`Placed`), and their views. */
const FAR_MODELS = ["palm", "sakura", "broadleaf", "pine"] as const;
const FAR_META: Record<(typeof FAR_MODELS)[number], ImpostorMeta> = {
  palm: palmFar,
  sakura: sakuraFar,
  broadleaf: broadleafFar,
  pine: pineFar,
};
/** Each species' atlases (KTX2), albedo with coverage then two-channel normals; then the far models'. */
const FOREST_TEXTURES = [...FOREST_SPECIES, ...FAR_MODELS].flatMap((k) => [
  `/textures/islands/trees/${k}_color.ktx2`,
  `/textures/islands/trees/${k}_normal.ktx2`,
]);
/** The far colour cache's size (texels a side, 0.6 m each) and the distance (m) beyond which the ground reads it. */
const BAKE_SIZE = 2048;
const BAKED_FROM = 900;
/** The ground material's far colour cache (one island): unused (∞) until baked. */
const farGround = { tBaked: { value: null as Texture | null }, uBakedFrom: { value: 1e9 } };
/** Each texture's tile size on the ground (m): about its real-world size. */
const TILE = { sand: 30, rock: 32, grass: 18, soil: 20, coast: 15, floor: 3 };

/**
 * The ground (docs/PLAN.md Phase 6; owner, 2026-11-01: a coherent PBR material system, not uniform green): per-vertex
 * weights (`splat`: sand, rock, grass, forest floor; `splat2`: soil, coastal rock) blend CC0 Poly Haven ground sets,
 * each with its normal map (KTX2), sampled at about their real size: aerial beach, rocks, grass and dirt photographs,
 * coastal rocks, and forest leaves close to the camera (3 m tiles would repeat from afar, where the forest floor is
 * its shaded colour). Rock is also brought in per pixel wherever the ground is steep, from a threshold broken up by
 * noise (no clean contour), and is sampled triplanar (no texture smeared down a cliff). Each layer's normal tilts the
 * terrain's own; colour keeps two offset samples blended by noise (no visible tiling), normals one. Each layer is
 * sampled only where it shows. The rest of the weight is the built ground's own colour (vertex colour); the trees'
 * shade (islands.ts treeShade) darkens it all.
 */
function groundMaterial(
  maps: Texture[],
  tones: ReturnType<typeof groundTones>,
  shade: DataTexture,
  span: number,
  bake = false,
) {
  // The sky's light as fill: slopes turned from the sun are lit by the sky, not black (owner, 2026-11-02: rock
  // "almost black from the opposite side"; the 0.25 that suited the old canopy surface left shaded slopes unlit).
  const m = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.7,
  });
  if (bake) m.defines = { BAKE: "" };
  m.onBeforeCompile = (shader) => {
    GROUND_LAYERS.forEach((k, i) => (shader.uniforms[`t_${k}`] = { value: maps[i] }));
    RELIEF_LAYERS.forEach((k, i) => (shader.uniforms[`n_${k}`] = { value: maps[GROUND_LAYERS.length + i] }));
    shader.uniforms.uCanopyA = { value: tones.canopyA };
    shader.uniforms.uGrassTint = { value: tones.grass };
    shader.uniforms.tShade = { value: shade };
    shader.uniforms.uShadeSpan = { value: span };
    shader.uniforms.tBaked = bake ? { value: null } : farGround.tBaked;
    shader.uniforms.uBakedFrom = bake ? { value: 1e9 } : farGround.uBakedFrom;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec4 splat;\nattribute vec2 splat2;\nvarying vec4 vSplat;\nvarying vec2 vSplat2;\nvarying vec3 vGround;\nvarying vec3 vGNormal;\nvarying vec2 vLocal;",
      )
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGNormal = normalize(mat3(modelMatrix) * objectNormal);\nvSplat = splat;\nvSplat2 = splat2;\nvLocal = transformed.xz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D ${[...GROUND_LAYERS.map((k) => `t_${k}`), ...RELIEF_LAYERS.map((k) => `n_${k}`)].join(", ")}, tShade;
        uniform float uShadeSpan, uBakedFrom;
        uniform sampler2D tBaked;
        uniform vec3 uCanopyA, uGrassTint;
        varying vec4 vSplat;
        varying vec2 vSplat2;
        varying vec3 vGround;
        varying vec3 vGNormal;
        varying vec2 vLocal;
        float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float gNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
          return mix(mix(gHash(i), gHash(i + vec2(1, 0)), u.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), u.x), u.y);
        }
        // Far away a tile's repeats are smaller than a pixel: one sample does.
        bool farAway = false;
        // Two offset samples blended by noise: no visible tiling.
        vec3 tex2(sampler2D t, vec2 uv) {
          if (farAway) return texture2D(t, uv).rgb;
          float k = gNoise(uv * 0.37);
          return mix(texture2D(t, uv).rgb, texture2D(t, uv * 0.61 + vec2(0.37, 0.71)).rgb, smoothstep(0.3, 0.7, k));
        }
        // A normal map's tilt (KTX2 normal mode: x in RGB, y in alpha; the texture is not flipped, so the image's up
        // is -v): the tangent-plane offset along u and along v.
        vec2 tilt(sampler2D n, vec2 uv) { vec2 t = texture2D(n, uv).ga * 2.0 - 1.0; return vec2(t.x, -t.y); }
        // Triplanar: each axis's projection weighted by how squarely the surface faces it.
        vec3 triW(vec3 n) { vec3 b = pow(abs(n), vec3(4.0)); return b / (b.x + b.y + b.z); }
        vec3 tri(sampler2D t, vec3 p, vec3 b, float s) {
          return texture2D(t, p.zy / s).rgb * b.x + texture2D(t, p.xz / s).rgb * b.y + texture2D(t, p.xy / s).rgb * b.z;
        }
        vec3 triTilt(sampler2D n, vec3 p, vec3 b, float s) {
          vec2 x = tilt(n, p.zy / s), y = tilt(n, p.xz / s), z = tilt(n, p.xy / s);
          return vec3(0.0, x.y, x.x) * b.x + vec3(y.x, 0.0, y.y) * b.y + vec3(z.x, z.y, 0.0) * b.z;
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 w = vGround.xz;
        vec3 gn = normalize(vGNormal);
        float slope = 1.0 - gn.y;
        float dist = distance(vGround, cameraPosition);
        float near = 1.0 - smoothstep(70.0, 170.0, dist);
        // Normal maps only where their relief can show: beyond ~450 m their small mips are flat (measured: wasted taps).
        float relief = 1.0 - smoothstep(300.0, 450.0, dist);
        farAway = dist > 650.0;
        vec3 groundN = gn;
        if (dist < uBakedFrom) {
          float built = clamp(1.0 - dot(vSplat, vec4(1.0)) - vSplat2.x - vSplat2.y, 0.0, 1.0);
          // Steep ground shows rock, whatever the vertex weights say, from a threshold broken up by noise.
          float edge = 0.38 + 0.12 * gNoise(w * 0.045);
          float steep = smoothstep(edge, edge + 0.2, slope) * (1.0 - built);
          float sandW = vSplat.x;
          float rockW = max(vSplat.y, steep);
          float grassW = vSplat.z * (1.0 - steep);
          float floorW = vSplat.w * (1.0 - smoothstep(0.55, 0.75, slope));
          float soilW = vSplat2.x * (1.0 - steep * 0.7);
          float coastW = vSplat2.y;
          float sum = sandW + rockW + grassW + floorW + soilW + coastW;
          vec3 natural = vec3(0.0);
          vec3 bend = vec3(0.0); // the layers' normal tilt, world space
          vec2 pl; // a planar layer's uv
          if (sandW > 0.003) {
            pl = w / ${TILE.sand.toFixed(1)};
            natural += tex2(t_sand, pl) * sandW;
          }
          if (rockW > 0.003) {
            vec3 b = triW(gn);
            vec3 r = tri(t_rock, vGround, b, ${TILE.rock.toFixed(1)});
            natural += mix(r, vec3(dot(r, vec3(0.33))), 0.3) * vec3(0.8, 0.82, 0.84) * rockW; // grey, cool stone
            if (relief > 0.0) bend += triTilt(n_rock, vGround, b, ${TILE.rock.toFixed(1)}) * 0.9 * rockW * relief;
          }
          if (grassW > 0.003) {
            pl = w / ${TILE.grass.toFixed(1)};
            float field = gNoise(w * 0.006) * 0.6 + gNoise(w * 0.021) * 0.4; // dry to lush across fields and slopes
            vec3 g = tex2(t_grass, pl) * uGrassTint * 0.95;
            natural += g * mix(vec3(1.05, 0.98, 0.78), vec3(0.74, 0.86, 0.68), field) * grassW;
            if (relief > 0.0) { vec2 t = tilt(n_grass, pl); bend += vec3(t.x, 0.0, t.y) * 0.6 * grassW * relief; }
          }
          if (soilW > 0.003) {
            pl = w / ${TILE.soil.toFixed(1)};
            vec3 d = tex2(t_soil, pl);
            natural += mix(d, vec3(dot(d, vec3(0.33))), 0.3) * vec3(0.66, 0.66, 0.62) * soilW; // darker, cooler earth
            if (relief > 0.0) { vec2 t = tilt(n_soil, pl); bend += vec3(t.x, 0.0, t.y) * 0.7 * soilW * relief; }
          }
          if (coastW > 0.003) {
            pl = w / ${TILE.coast.toFixed(1)};
            natural += tex2(t_coast, pl) * 0.8 * coastW;
            if (relief > 0.0) { vec2 t = tilt(n_coast, pl); bend += vec3(t.x, 0.0, t.y) * 0.9 * coastW * relief; }
          }
          if (floorW > 0.003) {
            // Afar: shaded litter, its light and shade from the dirt photograph; close: the forest leaves themselves.
            float litter = dot(texture2D(t_soil, w / 9.0).rgb, vec3(0.33));
            float mottle = gNoise(w * 0.14) * 0.6 + gNoise(w * 0.5) * 0.4;
            vec3 col = mix(uCanopyA, vec3(0.12, 0.1, 0.06), 0.3 + 0.3 * gNoise(w * 0.03)) * (0.5 + 0.6 * litter) * (0.7 + 0.45 * mottle);
            if (near > 0.0) {
              pl = w / ${TILE.floor.toFixed(1)};
              col = mix(col, texture2D(t_floor, pl).rgb * 0.7, near);
              vec2 t = tilt(n_soil, pl); bend += vec3(t.x, 0.0, t.y) * 0.6 * near * floorW;
            }
            natural += col * floorW;
          }
          natural = sum > 0.0001 ? natural / sum * (1.0 - built) : vec3(0.0);
          // Built ground: its own colour with the grass photograph's light and shade (lawns read as grass, not paint).
          float lawn = dot(tex2(t_grass, w / ${TILE.grass.toFixed(1)}).rgb, vec3(0.33));
          diffuseColor.rgb = natural + diffuseColor.rgb * built * (0.7 + 0.75 * lawn) * (0.9 + 0.15 * gNoise(w * 0.05));
          // The trees' shade (islands.ts treeShade): out of the sun, the sky's light still reaches it.
          diffuseColor.rgb *= 1.0 - 0.5 * texture2D(tShade, vLocal / uShadeSpan + 0.5).r;
          groundN = normalize(gn + (sum > 0.0001 ? bend / sum * (1.0 - built) : vec3(0.0)));
        } else {
          // Far away: the same far colour, baked once from above (bakeGround), one sample instead of six layers.
          diffuseColor.rgb = texture2D(tBaked, vec2(0.5 - vLocal.x / uShadeSpan, 0.5 + vLocal.y / uShadeSpan)).rgb;
        }
        #ifdef BAKE
          gl_FragColor = vec4(diffuseColor.rgb, 1.0);
          return;
        #endif`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(groundN, 0.0)).xyz);",
      );
  };
  return m;
}

/** The downloaded models (ASSETS.md): CC0 from Poly Haven, CC-BY from Sketchfab (credited on /lite), optimised. */
const MODELS: Record<ModelName, string> = {
  boulder: "/models/islands/boulder.glb",
  crag: "/models/islands/mountainside.glb",
  ship: "/models/islands/dutch-ship.glb",
  temple: "/models/islands/temple.glb",
  torii: "/models/islands/torii.glb",
  sakura: "/models/islands/sakura.glb",
  palm: "/models/islands/palm.glb",
  shrub: "/models/islands/shrub-02.glb",
  fern: "/models/islands/fern-02.glb",
  cover: "/models/islands/shrub-04.glb",
  tyre: "/models/islands/tyre.glb",
  lamp: "/models/islands/street-lamp.glb",
  lifebuoy: "/models/islands/lifebuoy.glb",
  buoy: "/models/islands/channel-buoy.glb",
  crate: "/models/islands/crate.glb",
  barrel: "/models/islands/barrel.glb",
  handtruck: "/models/islands/hand-truck.glb",
  pier: "/models/islands/pier-section.glb",
  bollard: "/models/islands/bollard.glb",
  ropecoil: "/models/islands/rope-coil.glb",
  crane: "/models/islands/dock-crane.glb",
  fishing: "/models/islands/fishing-boat.glb",
  yacht: "/models/islands/yacht.glb",
  dinghy: "/models/islands/dinghy.glb",
  broadleaf: "/models/islands/broadleaf.glb",
  pine: "/models/islands/pine.glb",
};
/** Natural models (foliage, stone): made matte (see partsOf). Boats, the crane and the rest keep their own finishes. */
const NATURAL = new Set<ModelName>([
  "boulder",
  "crag",
  "palm",
  "sakura",
  "shrub",
  "fern",
  "cover",
  "broadleaf",
  "pine",
]);
/** Colour overrides for models whose own material does not suit (the bollard ships near-black and featureless). */
const COLOUR: Partial<Record<ModelName, string>> = { bollard: "#34383B" };
/** Foliage tints for model trees (their leaves and their impostors alike), to sit in the island's forest. */
const FOLIAGE: Partial<Record<ModelName, Color>> = {
  broadleaf: new Color(0.68, 0.78, 0.58),
  pine: new Color(0.82, 0.9, 0.8),
};
/** Models whose meshes are different plants side by side (variants): each placement takes one, centred on it. */
const VARIANTS = new Set<ModelName>(["shrub", "fern"]);

/** Each mesh of a loaded model with its transform inside the model (so instances keep the model's own layout). */
function partsOf(scene: Object3D, name: ModelName) {
  scene.updateMatrixWorld(true);
  const parts: { geometry: BufferGeometry; material: Material; local: Matrix4 }[] = [];
  scene.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh) {
      const material = m.material as Material;
      // Foliage cards (the palm fronds' mask, the sakura's blended blossom) cut out with alpha-to-coverage: hundreds of
      // instances can't be depth-sorted, and a hard cut-off thins them to bare twigs in the far mip levels.
      if (material.transparent || material.alphaTest > 0)
        Object.assign(material, {
          transparent: false,
          alphaTest: 0.15,
          alphaToCoverage: true,
          depthWrite: true,
        });
      // Foliage and stone scatter light, they don't mirror the sky or sun: their packed metal/roughness maps made the
      // palm fronds read white in sunlight, so the natural models are matte and non-metallic.
      if (material instanceof MeshStandardMaterial && NATURAL.has(name))
        Object.assign(material, { envMapIntensity: 0.35, metalness: 0, roughness: 1 });
      // Foliage toned to the island's forest (the model's own leaves are a brighter, yellower green).
      if (material instanceof MeshStandardMaterial && FOLIAGE[name] && material.alphaToCoverage)
        material.color.multiply(FOLIAGE[name]!);
      if (material instanceof MeshStandardMaterial && COLOUR[name])
        Object.assign(material, { color: new Color(COLOUR[name]), metalness: 0.5, roughness: 0.55 });
      parts.push({ geometry: m.geometry, material, local: m.matrixWorld.clone() });
    }
  });
  return parts;
}

/** Instances of a model's every mesh at `placements` (island-local transforms), filled once. */
/**
 * Splits instances into map cells (island-local, `CELL` m square), so each cell is its own instanced mesh with its own
 * bounds and the renderer culls the cells out of view: one mesh spanning the whole island is never culled.
 */
const CELL = 300;
function byCell<T>(items: T[], at: (item: T) => Matrix4) {
  const cells = new Map<string, T[]>();
  for (const item of items) {
    const e = at(item).elements;
    const key = `${Math.floor(e[12] / CELL)},${Math.floor(e[14] / CELL)}`;
    (cells.get(key) ?? cells.set(key, []).get(key)!).push(item);
  }
  return [...cells.values()];
}

/** One model's instances in one cell: an instanced mesh per part of the model. */
function PlacedCell({
  parts,
  placements,
  range,
}: {
  parts: ReturnType<typeof partsOf>;
  placements: Matrix4[];
  range?: number;
}) {
  const refs = useRef<(InstancedMesh | null)[]>([]);
  const cell = useRef<Group>(null);
  // The cell's middle (island-local), for its draw range.
  const middle = useMemo(() => middleOf(placements), [placements]);
  useFrame(({ camera }) => {
    if (!range || !cell.current) return;
    point.copy(middle).applyMatrix4(cell.current.matrixWorld);
    cell.current.visible = camera.position.distanceTo(point) < range + CELL * 0.7;
  });
  useLayoutEffect(() => {
    const m = new Matrix4();
    parts.forEach((part, k) => {
      const mesh = refs.current[k];
      if (!mesh) return;
      placements.forEach((p, i) => mesh.setMatrixAt(i, m.multiplyMatrices(p, part.local)));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [parts, placements]);
  return (
    <group ref={cell}>
      {parts.map((part, k) => (
        <instancedMesh
          key={k}
          ref={(m) => void (refs.current[k] = m)}
          args={[part.geometry, part.material, placements.length]}
          raycast={() => {}}
        />
      ))}
    </group>
  );
}

/**
 * Draw ranges (m from the camera to a cell's edge) for small models: from the island overview (≈ 1 km out) shrubs,
 * ferns, ground cover and rope coils are a pixel or two, carried by the forest floor and the trees, yet were most of the
 * detail layer's 3,000 instances and 2 M triangles. They still draw in every district and close view.
 */
const RANGE: Partial<Record<ModelName, number>> = {
  shrub: 380,
  fern: 300,
  cover: 380,
  ropecoil: 250,
  dinghy: 500,
  boulder: 700,
};

/**
 * Palms and cherry trees are full models within this distance (m, to a cell's edge) and impostors beyond (their
 * cut-out leaves were the island's single largest cost from the overview: ≈ 6–10 ms of GPU time a frame, measured).
 */
const NEAR_MODELS = 220;

/** The middle of some placements (island-local), for a cell's draw range. */
function middleOf(placements: Matrix4[]) {
  return placements
    .reduce((v, p) => v.add(new Vector3().setFromMatrixPosition(p)), new Vector3())
    .divideScalar(Math.max(1, placements.length));
}

/** A model's instances at `placements` (island-local transforms), cell by cell. */
function Placed({
  name,
  placements,
  variants = false,
  impostor,
}: {
  name: ModelName;
  placements: Matrix4[];
  variants?: boolean;
  /** Its far level of detail: impostors of the model (palms, cherries) beyond NEAR_MODELS, the model within. */
  impostor?: ShaderMaterial;
}) {
  const { scene } = useShipGLTF(MODELS[name]);
  const parts = useMemo(() => partsOf(scene, name), [scene, name]);
  // Variants: one plant per placement (by turn), each recentred on its own footprint.
  const groups = useMemo(() => {
    if (!variants) return [{ parts, placements }];
    return parts.map((part, k) => {
      part.geometry.computeBoundingBox();
      const c = part.geometry.boundingBox!.getCenter(new Vector3()).applyMatrix4(part.local);
      const local = new Matrix4().makeTranslation(-c.x, 0, -c.z).multiply(part.local);
      return { parts: [{ ...part, local }], placements: placements.filter((_, i) => i % parts.length === k) };
    });
  }, [parts, placements, variants]);
  const cells = useMemo(
    () =>
      groups.flatMap((g) => byCell(g.placements, (m) => m).map((c) => ({ parts: g.parts, placements: c }))),
    [groups],
  );
  return (
    <>
      {cells.map((c, i) => (
        <PlacedCell
          key={i}
          parts={c.parts}
          placements={c.placements}
          range={impostor ? NEAR_MODELS : RANGE[name]}
        />
      ))}
      {impostor &&
        cells.map((c, i) => (
          <ForestCell key={`far${i}`} matrices={c.placements} material={impostor} beyond={NEAR_MODELS} />
        ))}
    </>
  );
}

/** One kind of code-built tree in one cell. */
function TreeCell({ trees }: { trees: { geometry: BufferGeometry; matrices: Matrix4[]; colors: Color[] } }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    trees.matrices.forEach((m, j) => {
      mesh.setMatrixAt(j, m);
      mesh.setColorAt(j, trees.colors[j]);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [trees]);
  return (
    <instancedMesh ref={ref} args={[trees.geometry, undefined, trees.matrices.length]} raycast={() => {}}>
      <meshStandardMaterial roughness={0.9} />
    </instancedMesh>
  );
}

/** One quad, drawn facing the camera by the impostor shader. */
const QUAD = new PlaneGeometry(1, 1);
/** How far (m) a tree's quad reaches from its ground point: the culling bounds grow by it. */
const CROWN_REACH = 30;

/** The forest's trees in one map cell: one instanced draw of impostor quads (scene/ports/impostor.ts). */
function ForestCell({
  matrices,
  material,
  beyond,
}: {
  matrices: Matrix4[];
  material: ShaderMaterial;
  beyond?: number;
}) {
  const ref = useRef<InstancedMesh>(null);
  const middle = useMemo(() => middleOf(matrices), [matrices]);
  // A far level of detail (palms, cherries): drawn only beyond `beyond`, exactly where their models stop (PlacedCell).
  useFrame(({ camera }) => {
    if (beyond === undefined || !ref.current) return;
    point.copy(middle).applyMatrix4(ref.current.matrixWorld);
    ref.current.visible = camera.position.distanceTo(point) >= beyond + CELL * 0.7;
  });
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, j) => mesh.setMatrixAt(j, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += CROWN_REACH;
  }, [matrices]);
  return <instancedMesh ref={ref} args={[QUAD, material, matrices.length]} raycast={() => {}} />;
}

/**
 * Small detail (trees, palms, sakura, rocks) is drawn when the camera is on the island's business (arriving, the
 * overview, a district, a checkpoint) or within this distance (m) of its centre: from the helm or the start of the
 * journey (≈ 1.4 km) it is a few pixels and was the bulk of every frame.
 */
const DETAIL_NEAR = 1150;
const ON_ISLAND = new Set(["docking", "island", "district", "checkpoint"]);
/** Models that are detail (many small instances); the landmarks (temple, torii, ships) always draw. */
const DETAIL: ModelName[] = [
  "boulder",
  "crag",
  "palm",
  "sakura",
  "shrub",
  "fern",
  "cover",
  "ropecoil",
  "dinghy",
  "broadleaf",
  "pine",
];

/** Distance (m) from the island's centre beyond which the coarse terrain is drawn (the far side of the route). */
const FAR = 1600;
const point = new Vector3();

let builtIsland: ReturnType<typeof buildProjectIsland> | undefined;

/**
 * Builds the island (once per page: a few seconds of main-thread work), bakes the seabed and sets the surface sampler.
 * A module cache, not a memo: Archipelago suspends on each of its models and textures, and React drops the memos of a
 * render that never mounted, so a useMemo rebuilt it on every retry (38 builds, minutes without a frame). Experience
 * calls it once behind the loading screen, so the live scene never stalls on it.
 */
export function buildIsland() {
  if (builtIsland) return builtIsland;
  const built = buildProjectIsland();
  bakeShore(built.terrain);
  surface.at = (x, z) => {
    const [ix, iz] = worldToIsland(x, z);
    return Math.hypot(ix, iz) < island.radius * 1.4 ? built.surface(ix, iz) : -Infinity;
  };
  heights.at = (ix, iz) => built.terrain.height(ix, iz);
  return (builtIsland = built);
}

/** Each label's world point (district: over its middle; checkpoint: its landmark), computed once. */
function labelPoints() {
  return {
    harbour: islandPoint(island.harbour.plaza[0], 40, island.harbour.plaza[1] - 30),
    districts: island.districts.map((d) => {
      const [x, z] = d.at;
      return islandPoint(x, Math.max(10, heights.at(x, z)) + 45, z);
    }),
    checkpoints: island.districts.map((d) =>
      d.checkpoints.map((cp) => {
        const [x, z] = districtToIsland(d, cp.at[0], cp.at[1]);
        return islandPoint(x, heights.at(x, z) + cp.lift + 6, z);
      }),
    ),
  };
}

export function Archipelago() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const built = buildIsland();
  const labels = useMemo(() => labelPoints(), []);
  const maps = useKTX2(GROUND_TEXTURES, "/basis/");
  const shadeTexture = useMemo(() => {
    const { data, size } = built.shade;
    const tex = new DataTexture(data, size, size, RedFormat, UnsignedByteType);
    tex.magFilter = tex.minFilter = LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }, [built]);
  const terrainMaterial = useMemo(() => {
    maps.forEach((x, i) => {
      x.wrapS = x.wrapT = RepeatWrapping;
      x.colorSpace = i < GROUND_LAYERS.length ? SRGBColorSpace : NoColorSpace;
      x.anisotropy = gl.capabilities.getMaxAnisotropy();
      x.needsUpdate = true;
    });
    return groundMaterial(maps, groundTones("japanese"), shadeTexture, built.shade.span);
  }, [maps, gl, shadeTexture, built]);
  const lod = useMemo(() => {
    const lod = new LOD();
    const near = new Mesh(built.near, terrainMaterial);
    const far = new Mesh(built.far, terrainMaterial);
    for (const m of [near, far]) m.raycast = () => {};
    lod.addLevel(near, 0);
    lod.addLevel(far, FAR);
    return lod;
  }, [built, terrainMaterial]);
  const treeMaps = useKTX2(FOREST_TEXTURES, "/basis/");
  const forestMaterials = useMemo(() => {
    treeMaps.forEach((x, i) => {
      x.colorSpace = i % 2 === 0 ? SRGBColorSpace : NoColorSpace;
      x.anisotropy = 4;
    });
    const n = FOREST_SPECIES.length;
    return {
      forest: FOREST_SPECIES.map((k, i) =>
        impostorMaterial(treeMaps[2 * i], treeMaps[2 * i + 1], TREE_META[k], TREE_TINT[k]),
      ),
      far: Object.fromEntries(
        FAR_MODELS.map((k, i) => [
          k,
          impostorMaterial(treeMaps[2 * (n + i)], treeMaps[2 * (n + i) + 1], FAR_META[k], FOLIAGE[k]),
        ]),
      ) as Partial<Record<ModelName, ShaderMaterial>>,
    };
  }, [treeMaps]);
  const forestCells = useMemo(
    () =>
      FOREST_SPECIES.flatMap((k, i) =>
        byCell(built.forest[k], (m) => m).map((matrices) => ({
          matrices,
          material: forestMaterials.forest[i],
        })),
      ),
    [built, forestMaterials],
  );
  const group = useRef<Group>(null);
  const detail = useRef<Group>(null);

  // The ground's far colour, baked once from above (owner, 2026-11-02: performance; the terrain's six-layer shader was
  // the overview's largest cost on slower GPUs and on software WebGL): the same material in its BAKE mode, from a
  // camera high over the island so every pixel takes its far path, into a 2048² half-float texture over the terrain's
  // square; beyond BAKED_FROM the ground reads it instead of blending its layers. Lighting stays live.
  useEffect(() => {
    const g = group.current;
    if (!g) return;
    g.updateMatrixWorld(true);
    const span = built.shade.span;
    const bakeMaterial = groundMaterial(maps, groundTones("japanese"), shadeTexture, span, true);
    const mesh = new Mesh(built.near, bakeMaterial);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(g.matrixWorld);
    mesh.matrixWorld.copy(g.matrixWorld);
    const bakeScene = new Scene().add(mesh);
    const cam = new OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 1, 9000);
    cam.position.copy(g.localToWorld(new Vector3(0, 4000, 0)));
    cam.up.set(0, 0, 1).transformDirection(g.matrixWorld);
    cam.lookAt(g.localToWorld(new Vector3()));
    cam.updateMatrixWorld();
    const target = new WebGLRenderTarget(BAKE_SIZE, BAKE_SIZE, {
      type: HalfFloatType,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
    });
    const previous = gl.getRenderTarget();
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(bakeScene, cam);
    gl.setRenderTarget(previous);
    bakeMaterial.dispose();
    farGround.tBaked.value = target.texture;
    farGround.uBakedFrom.value = BAKED_FROM;
    return () => {
      farGround.uBakedFrom.value = 1e9;
      farGround.tBaked.value = null;
      target.dispose();
    };
  }, [gl, built, maps, shadeTexture]);
  const treeCells = useMemo(
    () =>
      built.trees.flatMap((t) =>
        byCell(
          t.matrices.map((m, i) => ({ m, c: t.colors[i] })),
          (x) => x.m,
        ).map((cell) => ({
          geometry: t.geometry,
          matrices: cell.map((x) => x.m),
          colors: cell.map((x) => x.c),
        })),
      ),
    [built],
  );

  // Compiled up front (the scene warm-up may run before it is in view), so the arrival never stalls on it.
  useEffect(() => {
    if (group.current) gl.compile(group.current, camera, scene);
  }, [gl, camera, scene]);

  // Each frame: the screen position of every label the overlay may show (ui/IslandGuide).
  useFrame(({ size }) => {
    if (detail.current && group.current)
      detail.current.visible =
        ON_ISLAND.has(useExp.getState().state.name) ||
        camera.position.distanceTo(group.current.position) < DETAIL_NEAR;
    const project = (p: Vector3, out: { x: number; y: number; front: boolean }) => {
      point.copy(p).project(camera);
      out.front = point.z < 1 && Math.abs(point.x) < 1.2 && Math.abs(point.y) < 1.2;
      out.x = (point.x * 0.5 + 0.5) * size.width;
      out.y = (-point.y * 0.5 + 0.5) * size.height - bleed.top;
    };
    project(labels.harbour, archipelago.harbour);
    labels.districts.forEach((p, i) => project(p, archipelago.districts[i]));
    labels.checkpoints.forEach((list, i) =>
      list.forEach((p, j) => project(p, archipelago.checkpoints[i][j])),
    );
  });

  return (
    <group ref={group} position={[ISLAND.world[0], 0, ISLAND.world[1]]} rotation-y={ISLAND.yaw}>
      <primitive object={lod} />
      <group ref={detail}>
        {treeCells.map((trees, k) => (
          <TreeCell key={k} trees={trees} />
        ))}
        {forestCells.map(({ matrices, material }, k) => (
          <ForestCell key={k} matrices={matrices} material={material} />
        ))}
        {DETAIL.map((m) => (
          <Placed
            key={m}
            name={m}
            placements={built.props[m]}
            variants={VARIANTS.has(m)}
            impostor={forestMaterials.far[m]}
          />
        ))}
      </group>
      {MODEL_NAMES.filter((m) => !DETAIL.includes(m)).map((m) => (
        <Placed key={m} name={m} placements={built.props[m]} />
      ))}
      {built.buildings.map(({ geometry, material }, k) => (
        <mesh key={k} geometry={geometry} material={material} raycast={() => {}} />
      ))}
    </group>
  );
}
