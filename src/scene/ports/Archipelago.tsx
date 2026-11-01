"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useKTX2, useTexture } from "@react-three/drei";
import {
  Color,
  InstancedMesh,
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
import { SUN } from "../environment/sky";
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

/** The CC0 aerial photographs the ground is textured from (public/textures/islands; ASSETS.md). */
const GROUND_TEXTURES = ["sand", "rock", "grass"].map(
  (k) =>
    `/textures/islands/${{ sand: "aerial_beach_01", rock: "aerial_rocks_02", grass: "aerial_grass_rock" }[k]}_diff_1k.jpg`,
);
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
/** Each species' atlases (KTX2), albedo with coverage then two-channel normals. */
const FOREST_TEXTURES = FOREST_SPECIES.flatMap((k) => [
  `/textures/islands/trees/${k}_color.ktx2`,
  `/textures/islands/trees/${k}_normal.ktx2`,
]);
/** Each texture's tile size on the ground (m): about its real-world size. */
const TILE = { sand: 30, rock: 32, grass: 18 };

/**
 * The ground (docs/PLAN.md Phase 6; owner, 2026-10-30: no mottled, stretched look): per-vertex weights (`splat`: sand,
 * rock, grass, canopy) blend the CC0 aerial photographs; rock is also brought in per pixel wherever the ground is steep,
 * and is sampled triplanar (from the three axes by the surface's facing) so cliffs never show a texture smeared down
 * them; grass varies at the scale of fields and slopes (dry to lush), not in speckles; the forest canopy is drawn as
 * tree crowns seen from above (a cell per crown, its own tone, a sunlit dome with dark gaps), lit from the scene's sun.
 * The rest of the weight is the built ground's own colour (vertex colour). Each layer is sampled only where it shows.
 */
function groundMaterial(maps: Texture[], tones: ReturnType<typeof groundTones>) {
  // Little sky reflection: foliage and soil scatter, they don't mirror the sky (a strong sky reflection over a dark
  // canopy reads as mint, not forest).
  const m = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.25,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tSand = { value: maps[0] };
    shader.uniforms.tRock = { value: maps[1] };
    shader.uniforms.tGrass = { value: maps[2] };
    shader.uniforms.uCanopyA = { value: tones.canopyA };
    shader.uniforms.uCanopyB = { value: tones.canopyB };
    shader.uniforms.uGrassTint = { value: tones.grass };
    shader.uniforms.uSun = { value: SUN };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec4 splat;\nvarying vec4 vSplat;\nvarying vec3 vGround;\nvarying vec3 vGNormal;",
      )
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGNormal = normalize(mat3(modelMatrix) * objectNormal);\nvSplat = splat;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D tSand, tRock, tGrass;
        uniform vec3 uCanopyA, uCanopyB, uGrassTint, uSun;
        varying vec4 vSplat;
        varying vec3 vGround;
        varying vec3 vGNormal;
        float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float gNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
          return mix(mix(gHash(i), gHash(i + vec2(1, 0)), u.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), u.x), u.y);
        }
        // Two offset samples blended by noise: no visible tiling.
        vec3 tex2(sampler2D t, vec2 uv) {
          float k = gNoise(uv * 0.37);
          return mix(texture2D(t, uv).rgb, texture2D(t, uv * 0.61 + vec2(0.37, 0.71)).rgb, smoothstep(0.3, 0.7, k));
        }
        // Triplanar: each axis's projection weighted by how squarely the surface faces it.
        vec3 tri(sampler2D t, vec3 p, vec3 n, float s) {
          vec3 b = pow(abs(n), vec3(4.0));
          b /= b.x + b.y + b.z;
          return texture2D(t, p.zy / s).rgb * b.x + texture2D(t, p.xz / s).rgb * b.y + texture2D(t, p.xy / s).rgb * b.z;
        }
        // The forest floor under the trees: shaded leaf litter and undergrowth, mottled at the scale of the crowns.
        vec3 canopy(vec2 p) {
          float litter = dot(texture2D(tGrass, p / 7.0).rgb, vec3(0.33));
          float mottle = gNoise(p * 0.14) * 0.6 + gNoise(p * 0.5) * 0.4;
          vec3 col = mix(uCanopyA, vec3(0.12, 0.1, 0.06), 0.3 + 0.3 * gNoise(p * 0.03));
          return col * (0.45 + 0.6 * litter) * (0.7 + 0.45 * mottle); // shaded: gaps between crowns read as shade
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 w = vGround.xz;
        vec3 gn = normalize(vGNormal);
        float slope = 1.0 - gn.y;
        float built = clamp(1.0 - dot(vSplat, vec4(1.0)), 0.0, 1.0);
        // Steep ground shows rock, whatever the vertex weights say (cliffs, cuttings, the ridge's crags).
        float sandW = vSplat.x;
        float rockW = max(vSplat.y, smoothstep(0.42, 0.62, slope) * (1.0 - built));
        float grassW = vSplat.z * (1.0 - smoothstep(0.42, 0.62, slope));
        float canopyW = vSplat.w * (1.0 - smoothstep(0.55, 0.75, slope));
        float sum = sandW + rockW + grassW + canopyW;
        vec3 natural = vec3(0.0);
        if (sandW > 0.003) natural += tex2(tSand, w / ${TILE.sand.toFixed(1)}) * sandW;
        if (rockW > 0.003) natural += tri(tRock, vGround, gn, ${TILE.rock.toFixed(1)}) * 0.7 * rockW;
        if (grassW > 0.003) {
          float field = gNoise(w * 0.006) * 0.6 + gNoise(w * 0.021) * 0.4; // dry to lush across fields and slopes
          vec3 g = tex2(tGrass, w / ${TILE.grass.toFixed(1)}) * uGrassTint * 0.95;
          natural += g * mix(vec3(1.05, 0.98, 0.78), vec3(0.74, 0.86, 0.68), field) * grassW;
        }
        if (canopyW > 0.003) natural += canopy(w) * canopyW;
        natural = sum > 0.0001 ? natural / sum * (1.0 - built) : vec3(0.0);
        // Built ground: its own colour with the grass photograph's light and shade (lawns read as grass, not paint).
        float lawn = dot(tex2(tGrass, w / ${TILE.grass.toFixed(1)}).rgb, vec3(0.33));
        diffuseColor.rgb = natural + diffuseColor.rgb * built * (0.7 + 0.75 * lawn) * (0.9 + 0.15 * gNoise(w * 0.05));`,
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
};
/** Natural models (foliage, stone): made matte (see partsOf). Boats, the crane and the rest keep their own finishes. */
const NATURAL = new Set<ModelName>(["boulder", "crag", "palm", "sakura", "shrub", "fern", "cover"]);
/** Colour overrides for models whose own material does not suit (the bollard ships near-black and featureless). */
const COLOUR: Partial<Record<ModelName, string>> = { bollard: "#34383B" };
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
  const middle = useMemo(
    () =>
      placements
        .reduce((v, p) => v.add(new Vector3().setFromMatrixPosition(p)), new Vector3())
        .divideScalar(Math.max(1, placements.length)),
    [placements],
  );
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

/** A model's instances at `placements` (island-local transforms), cell by cell. */
function Placed({
  name,
  placements,
  variants = false,
}: {
  name: ModelName;
  placements: Matrix4[];
  variants?: boolean;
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
        <PlacedCell key={i} parts={c.parts} placements={c.placements} range={RANGE[name]} />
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
function ForestCell({ matrices, material }: { matrices: Matrix4[]; material: ShaderMaterial }) {
  const ref = useRef<InstancedMesh>(null);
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
  const maps = useTexture(GROUND_TEXTURES, (t) =>
    (Array.isArray(t) ? t : [t]).forEach((x) => {
      x.wrapS = x.wrapT = RepeatWrapping;
      x.colorSpace = SRGBColorSpace;
      x.anisotropy = gl.capabilities.getMaxAnisotropy();
    }),
  );
  const terrainMaterial = useMemo(() => groundMaterial(maps, groundTones("japanese")), [maps]);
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
    return FOREST_SPECIES.map((k, i) =>
      impostorMaterial(treeMaps[2 * i], treeMaps[2 * i + 1], TREE_META[k], TREE_TINT[k]),
    );
  }, [treeMaps]);
  const forestCells = useMemo(
    () =>
      FOREST_SPECIES.flatMap((k, i) =>
        byCell(built.forest[k], (m) => m).map((matrices) => ({ matrices, material: forestMaterials[i] })),
      ),
    [built, forestMaterials],
  );
  const group = useRef<Group>(null);
  const detail = useRef<Group>(null);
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
          <Placed key={m} name={m} placements={built.props[m]} variants={VARIANTS.has(m)} />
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
