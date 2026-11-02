import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import shipDeck from "@/experience/sequences/shipDeck.json";
import { worldToIsland } from "@/experience/archipelago";
import { SUN } from "../environment/sky";
import {
  districtToIsland,
  island,
  islandToDistrict,
  type District,
  type IslandTheme,
} from "@/content/island";

// The project islands (content/ports.ts; docs/PLAN.md Phase 6; owner, 2026-10-30: realistic, substantial, each its own
// geography; references: a karst archipelago, a coastal circuit, a temple compound, a lagoon resort, a hillside campus).
// Each island is a height field of its own: a domain-warped coastline with coves and headlands, rocky islets off it, a
// shelf shoaling gradually to the beach, ridged hills, and level ground only where it is built on. Natural ground is
// covered by a forest canopy surface (the ground raised by the trees' height, with crown-scale relief) and textured in
// the shader from CC0 aerial photographs (sand, rock, grass) by per-vertex weights (`splat`); built ground keeps its
// own colour. Instanced trees (several species) stand at forest edges and in gardens. Architecture is merged per
// material at real proportions. Island-local metres: sea level y = 0; the developed side faces the sea in front of the
// arc (local −x for APEX F1 and Healio, +x for ReConnect and Grant Agent System: `FRONT`).

// --- Noise -------------------------------------------------------------------------------------------------------
function hash(x: number, y: number, seed: number) {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
function vnoise(x: number, y: number, seed: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
/** Fractal noise, roughly −1 … 1. */
export function fbm(x: number, y: number, seed: number, octaves = 5) {
  let v = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * (vnoise(x * f, y * f, seed + i * 13) * 2 - 1);
    amp *= 0.5;
    f *= 2.03;
  }
  return v;
}
/** Ridged noise 0 … 1: sharp crests, rounded valleys (the karst hills of the reference). */
function ridged(x: number, y: number, seed: number, octaves = 5) {
  let v = 0;
  let amp = 0.55;
  let f = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(vnoise(x * f, y * f, seed + i * 17) * 2 - 1);
    v += amp * n * n;
    norm += amp;
    amp *= 0.5;
    f *= 2.1;
  }
  return v / norm;
}
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
/** 1 inside an ellipse (centre, half-axes, rotation), easing to 0 over `soft` of its size beyond. */
function ellipse(x: number, z: number, cx: number, cz: number, ax: number, az: number, rot = 0, soft = 0.25) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const dx = x - cx;
  const dz = z - cz;
  const u = (dx * c - dz * s) / ax;
  const v = (dx * s + dz * c) / az;
  return 1 - smooth(1, 1 + soft, Math.hypot(u, v));
}

// --- Terrain -----------------------------------------------------------------------------------------------------
/**
 * An island's terrain: ground height at (x, z), how much of the ground there is built on (0 natural … 1 paved,
 * lawn or courtyard), and how much is under forest canopy (0 … 1).
 */
export type Terrain = {
  height: (x: number, z: number) => number;
  built: (x: number, z: number) => number;
  /** Built ground painted in its own colour: `built` without the roads' corridors (their verges stay natural). */
  paved?: (x: number, z: number) => number;
  forest: (x: number, z: number) => number;
  radius: number;
  /** 1 where the shore is sand, 0 where it is rock (the project island). */
  beach?: (x: number, z: number) => number;
  /** The rocky summit (local place, height, base radius), where exposed rock faces are set into the slope. */
  peak?: Peak;
};
type Peak = { x: number; z: number; height: number; base: number };

/** Which local x faces the sea in front of the arc (−1 or +1). */
const FRONT: Record<IslandTheme, 1 | -1> = { motorsport: -1, japanese: 1, wellness: -1, research: 1 };

/** Eases `h` to `level` where `mask` is 1. */
const flatten = (h: number, mask: number, level: number) => h + (level - h) * mask;

/** A forest wherever the ground is natural, above the beach, below the treeline and not too steep, with clearings. */
function forestOf(
  height: (x: number, z: number) => number,
  built: (x: number, z: number) => number,
  seed: number,
) {
  return (x: number, z: number) => {
    const y = height(x, z);
    if (y < 2.5) return 0;
    const slope = Math.hypot(height(x + 2, z) - height(x - 2, z), height(x, z + 2) - height(x, z - 2)) / 4;
    const clear = fbm(x / 70, z / 70, seed + 5, 3);
    return (
      smooth(2.5, 6, y) *
      // Forest over steep hills, thinning out on crags and cliffs (from ~42°, gone by ~53°) so their rock shows;
      // and a treeline below the crest (owner, 2026-11-01: one massif with exposed rock, vegetation by elevation).
      smooth(1.35, 0.9, slope) *
      smooth(195, 150, y) *
      (1 - smooth(0.1, 0.4, built(x, z))) *
      smooth(-0.42, -0.2, clear)
    );
  };
}

/** Built-ground colours (linear via Color): track apron, temple courtyard, lagoon water edge, campus paving. */
const BUILT: Record<IslandTheme, Color> = {
  motorsport: new Color("#4F6537"), // mown infield grass between the paved parts
  japanese: new Color("#8E8A72"), // raked gravel courtyard, weathered and mossy at its edges
  wellness: new Color("#3E5A2E"), // reeds and water-edge planting round the lagoon
  research: new Color("#4C6436"), // landscaped lawns between the campus buildings
};
const PAVING = new Color("#8A877F");
/** The canopy's height (m) and its two tones per island. */
const CANOPY: Record<IslandTheme, { height: number; a: string; b: string; grass: string }> = {
  motorsport: { height: 4, a: "#3F4A24", b: "#5C5A30", grass: "#A99B6E" }, // low dry scrub, golden grass
  japanese: { height: 16, a: "#2A4424", b: "#3D5A2F", grass: "#7E9561" },
  wellness: { height: 18, a: "#244222", b: "#3A5E2E", grass: "#73915A" },
  research: { height: 14, a: "#2E4826", b: "#425F32", grass: "#7A935E" },
};

/** The terrain mesh at `segments` × `segments`: the ground, splat weights (the forest's as its floor) and built colour. */
function terrainMesh(t: Terrain, seed: number, segments: number) {
  const size = t.radius * 2.9;
  const g = new PlaneGeometry(size, size, segments, segments).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const forest = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    forest[i] = t.forest(x, z);
    p.setY(i, t.height(x, z)); // the trees stand on it (plantForest), no canopy surface over it
  }
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const splat = new Float32Array(p.count * 4);
  const splat2 = new Float32Array(p.count * 2);
  const colors = new Float32Array(p.count * 3);
  const c = new Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const ground = t.height(x, z);
    const slope = 1 - n.getY(i);
    // Built ground as painted: its edge wanders with noise, so no district sits on a clean oval or slab of lawn (the
    // grading under it is unchanged).
    // Only the solid part of built ground is painted (from about half its weight): its soft margins, where the
    // grading eases out, show the natural ground, so a district never sits in a halo of lawn or gravel.
    const edge = 0.5 + 0.3 * vnoise(x / 26, z / 26, seed + 71);
    const built = smooth(edge - 0.15, edge + 0.15, (t.paved ?? t.built)(x, z)) * smooth(0.5, 1.5, ground);
    const canopyW = forest[i] * (1 - built);
    // Sand only where the shore is a beach; rocky shores show their own weathered coastal rock down to the water.
    const beach = t.beach?.(x, z) ?? 1;
    const sand = smooth(2.6, 1.2, ground) * beach * (1 - canopyW);
    const open = (1 - sand) * (1 - canopyW) * (1 - built);
    const coast = open * smooth(7, 1, ground) * smooth(-3, -1, ground) * (1 - beach);
    const rock = open * (1 - coast) * Math.max(smooth(0.45, 0.7, slope), smooth(95, 130, ground) * 0.6);
    // Soil between the grass and the rock (owner, 2026-11-01: rock-to-soil transitions): on moderate slopes below the
    // crags, as scree high up, and in patches of bare earth broken up by noise.
    const bare = smooth(0.6, 0.8, vnoise(x / 38, z / 38, seed + 73));
    const soil = Math.min(
      Math.max(0, 1 - built - canopyW - sand - rock - coast),
      open * Math.max(smooth(0.1, 0.24, slope) * 0.4, smooth(125, 170, ground) * 0.45, bare * 0.3),
    );
    const free = Math.max(0, 1 - built - canopyW - sand - rock - coast - soil);
    // Natural weights (sand, rock, grass, forest floor; soil, coastal rock) sum to 1 − built; the shader fills the rest
    // with the built colour.
    splat.set([sand, rock, free, canopyW], i * 4);
    splat2.set([soil, coast], i * 2);
    // Built ground takes its district's colour (paving for the quay and roads, which their own surfaces cover).
    const near = island.districts.find((d) => Math.hypot(x - d.at[0], z - d.at[1]) < d.radius * 1.6);
    c.copy(near ? BUILT[near.theme] : PAVING);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("splat", new Float32BufferAttribute(splat, 4));
  g.setAttribute("splat2", new Float32BufferAttribute(splat2, 2));
  g.setAttribute("color", new Float32BufferAttribute(colors, 3));
  g.deleteAttribute("uv");
  return g;
}

/** The terrain material's per-island colours (the textures are shared, set by the archipelago). */
export const groundTones = (theme: IslandTheme) => ({
  canopyA: new Color(CANOPY[theme].a),
  canopyB: new Color(CANOPY[theme].b),
  grass: new Color(CANOPY[theme].grass),
});

// --- Vegetation ----------------------------------------------------------------------------------------------------
const clean = (g: BufferGeometry) => {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute("uv");
  return n;
};
/** A conifer (Japanese cedar, pine): a trunk and tiers of foliage narrowing upwards (unit size). */
const CONIFER = mergeGeometries([
  clean(new CylinderGeometry(0.08, 0.12, 1.2, 5).translate(0, 0.6, 0)),
  clean(new ConeGeometry(0.95, 1.5, 7).translate(0, 1.5, 0)),
  clean(new ConeGeometry(0.75, 1.3, 7).translate(0, 2.2, 0)),
  clean(new ConeGeometry(0.5, 1.2, 7).translate(0, 2.9, 0)),
])!;
/** A broadleaf tree: a trunk and a crown of irregular clumps. */
const BROADLEAF = mergeGeometries([
  clean(new CylinderGeometry(0.1, 0.15, 1.1, 5).translate(0, 0.55, 0)),
  clean(new IcosahedronGeometry(0.75, 1).scale(1, 0.72, 1).translate(0, 1.4, 0)),
  clean(new IcosahedronGeometry(0.55, 1).scale(1, 0.8, 1).translate(0.45, 1.6, 0.15)),
  clean(new IcosahedronGeometry(0.5, 1).scale(1, 0.8, 1).translate(-0.4, 1.55, -0.3)),
  clean(new IcosahedronGeometry(0.45, 1).translate(0.05, 1.9, 0.35)),
])!;
const SPECIES = { conifer: CONIFER, broadleaf: BROADLEAF, palm: BROADLEAF }; // "palm": positions for the model
type Species = keyof typeof SPECIES;
export type Trees = { geometry: BufferGeometry; matrices: Matrix4[]; colors: Color[] };

/**
 * Trees of one species: along forest edges (where the canopy thins out), in clusters, and, with `inBuilt`, in the
 * gardens and lawns of the built ground; never on the beach, on rock or in water.
 */
function scatter(
  t: Terrain,
  seed: number,
  count: number,
  species: Species,
  tones: string[],
  inBuilt = false,
): Trees {
  const matrices: Matrix4[] = [];
  const colors: Color[] = [];
  for (let k = 0; matrices.length < count && k < count * 40; k++) {
    // Clustered: each tree near a seed point of its group.
    const g = Math.floor(k / 6);
    const cx = (hash(g, 1, seed) * 2 - 1) * t.radius * 1.05;
    const cz = (hash(g, 2, seed) * 2 - 1) * t.radius * 1.05;
    const x = cx + (hash(k, 7, seed) - 0.5) * 22;
    const z = cz + (hash(k, 8, seed) - 0.5) * 22;
    const y = t.height(x, z);
    if (y < 2.8) continue;
    const built = t.built(x, z);
    const forest = t.forest(x, z);
    const ok = inBuilt ? built > 0.35 && built < 0.9 : forest > 0.08 && forest < 0.75 && built < 0.05;
    if (!ok) continue;
    const s = (species === "palm" ? 4 : 3.4) + hash(k, 3, seed) * 3.6;
    matrices.push(
      new Matrix4().compose(
        new Vector3(x, y - 0.3, z),
        new Quaternion().setFromEuler(new Euler(0, hash(k, 4, seed) * 6.28, 0)),
        new Vector3(s, s * (species === "conifer" ? 1.2 : 1), s),
      ),
    );
    colors.push(
      new Color(tones[Math.floor(hash(k, 5, seed) * tones.length)]).offsetHSL(
        0,
        0,
        (hash(k, 6, seed) - 0.5) * 0.08,
      ),
    );
  }
  return { geometry: SPECIES[species], matrices, colors };
}

// --- Models -------------------------------------------------------------------------------------------------------
/** The downloaded models placed on the islands (public/models/islands; ASSETS.md), each as instances. */
export const MODEL_NAMES = [
  "boulder",
  "crag",
  "ship",
  "temple",
  "torii",
  "sakura",
  "palm",
  "shrub",
  "fern",
  "cover",
  "tyre",
  "lamp",
  "lifebuoy",
  "buoy",
  "crate",
  "barrel",
  "handtruck",
  "pier",
  "bollard",
  "ropecoil",
  "crane",
  "fishing",
  "yacht",
  "dinghy",
  "broadleaf",
  "pine",
] as const;
export type ModelName = (typeof MODEL_NAMES)[number];
/** Island-local placements per model, collected while an island is built. */
export type Props = Record<ModelName, Matrix4[]>;
/** Each model's height (m) as optimised (base at y = 0, centred), so placements can ask for a real height. */
const MODEL_HEIGHT: Record<ModelName, number> = {
  boulder: 0.88,
  crag: 10.5,
  ship: 24.7,
  temple: 3738,
  torii: 533,
  sakura: 0.417,
  palm: 6.28,
  shrub: 1.7,
  fern: 0.43,
  cover: 0.22,
  tyre: 0.6,
  lamp: 3.87,
  lifebuoy: 0.84,
  buoy: 2.66,
  crate: 0.46,
  barrel: 0.87,
  handtruck: 1.4,
  pier: 7.5,
  bollard: 1000, // the model's own units (mm)
  ropecoil: 7.22,
  crane: 7.54,
  fishing: 322.8,
  yacht: 0.96,
  dinghy: 1.08,
  broadleaf: 33.61,
  pine: 5.32,
};
/** A placement of `model` standing at (x, y, z), turned `yaw`, `height` metres tall. */
const place = (model: ModelName, x: number, y: number, z: number, yaw: number, height: number) =>
  new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromEuler(new Euler(0, yaw, 0)),
    new Vector3().setScalar(height / MODEL_HEIGHT[model]),
  );

// --- Architecture -------------------------------------------------------------------------------------------------
type Part = {
  /** A district's place and turn on the island, applied after the part's own (architecture is laid out per district). */
  frame?: Matrix4;
  geo: BufferGeometry;
  mat: string;
  at?: [number, number, number];
  rot?: [number, number, number];
};

const mat = (color: string, roughness = 0.85, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness });
/** Shared building materials (one each across the archipelago). */
export const MATERIALS: Record<string, MeshStandardMaterial> = {
  // Windows and lanterns lit warm from within (harbour lights; restrained, no bloom).
  lit: new MeshStandardMaterial({
    color: "#2D3A40",
    roughness: 0.15,
    metalness: 0.4,
    emissive: "#FFB866",
    emissiveIntensity: 0.35,
  }),
  concrete: mat("#A3A49F", 0.9),
  asphalt: mat("#2F3134", 0.95),
  line: mat("#E8E6DE", 0.8),
  kerb: mat("#B5352B", 0.7),
  gravel: mat("#9E907A", 1), // gravel traps and road verges
  road: mat("#5D5C57", 0.95), // the island's roads: weathered asphalt, lighter than the circuit's
  trail: mat("#9A876A", 1), // footpaths: packed earth and gravel
  barrier: mat("#3E5C7E", 0.6), // tyre-barrier covers
  darkglass: mat("#1E262C", 0.2, 0.4), // garage doors
  steel: mat("#B2B8BE", 0.4, 0.65),
  glass: mat("#3F5F72", 0.1, 0.6),
  cladding: mat("#8E9397", 0.6, 0.3),
  white: mat("#E6E2D7", 0.8),
  red: mat("#A8362B", 0.7),
  vermilion: mat("#A8422E", 0.75),
  wood: mat("#5B3722", 0.85),
  darkwood: mat("#3A281C", 0.85),
  tiles: mat("#3D4247", 0.7), // dark grey roof tiles
  stone: mat("#B7AE9C", 0.9),
  paving: mat("#7F7A71", 0.92), // the harbour plaza
  iron: mat("#2B2E31", 0.55, 0.6), // bollards, café table legs
  rope: mat("#9C8660", 0.95), // mooring lines
  water: mat("#2C5C67", 0.06, 0.3),
  timber: mat("#9C7A55", 0.8),
  thatch: mat("#8C8361", 0.95), // the wellness pavilions' living roofs
  copper: mat("#6E4F3E", 0.6, 0.35), // the campus centre's dome
};

/**
 * Facade detail for the glazed and clad walls: floor lines every 4 m and mullions every 2.5 m, from world position,
 * so every building reads with storeys and a window rhythm at no geometry cost (roofs, facing up, stay plain).
 */
function facade(m: MeshStandardMaterial, strength: number) {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFacade; varying vec3 vFacadeN;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvFacade = (modelMatrix * vec4(transformed, 1.0)).xyz; vFacadeN = normalize(mat3(modelMatrix) * objectNormal);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFacade; varying vec3 vFacadeN;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float wall = 1.0 - smoothstep(0.5, 0.8, abs(vFacadeN.y));
        float floors = smoothstep(0.06, 0.0, abs(fract(vFacade.y / 4.0) - 0.5) - 0.4);
        float along = abs(vFacadeN.x) > abs(vFacadeN.z) ? vFacade.z : vFacade.x;
        float mullions = smoothstep(0.05, 0.0, abs(fract(along / 2.5) - 0.5) - 0.44);
        diffuseColor.rgb *= 1.0 - ${strength.toFixed(2)} * wall * max(floors, mullions * 0.7);`,
      );
  };
}
facade(MATERIALS.glass, 0.55);
// The circuit's surfaces lie a few centimetres over the graded ground and each other: depth offsets keep them from
// flickering into one another at a distance (gravel under asphalt under paint and kerbs).
for (const [key, units] of [
  ["gravel", -2],
  ["asphalt", -4],
  ["kerb", -6],
  ["line", -6],
] as const)
  Object.assign(MATERIALS[key], {
    polygonOffset: true,
    polygonOffsetFactor: units / 2,
    polygonOffsetUnits: units,
  });
facade(MATERIALS.cladding, 0.45);
facade(MATERIALS.white, 0.3);

const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
const cyl = (r: number, h: number, seg = 16) => new CylinderGeometry(r, r, h, seg);
/** A hipped roof w × d with a ridge (top shrunk to `ridge` of the base) of height h, rotated to the axes. */
const hip = (w: number, d: number, h: number, ridge = 0.25) =>
  new CylinderGeometry(ridge, 1, h, 4, 1).rotateY(Math.PI / 4).scale(w / Math.SQRT2, 1, d / Math.SQRT2);

/** Merges parts into one geometry per material. */
function assemble(parts: Part[]) {
  const byMat = new Map<string, BufferGeometry[]>();
  const m = new Matrix4();
  for (const { geo, mat: key, at = [0, 0, 0], rot = [0, 0, 0], frame } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes))
      if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    m.compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(1, 1, 1));
    g.applyMatrix4(m);
    if (frame) g.applyMatrix4(frame);
    (byMat.get(key) ?? byMat.set(key, []).get(key)!).push(g);
  }
  return [...byMat].map(([key, geos]) => ({ geometry: mergeGeometries(geos)!, material: MATERIALS[key] }));
}

/**
 * A strip of `width` along a curve through `points`, draped `lift` above the terrain; with `edges`, only its two edge
 * lines (of that width), and with `where`, only the segments it accepts (curvature in rad/m).
 */
function ribbon(
  t: Terrain,
  points: [number, number][],
  width: number,
  lift: number,
  {
    closed = true,
    n = 360,
    edges = 0,
    where,
  }: { closed?: boolean; n?: number; edges?: number; where?: (curv: number) => boolean } = {},
) {
  const curve = new CatmullRomCurve3(
    points.map(([x, z]) => new Vector3(x, 0, z)),
    closed,
    "centripetal",
  );
  const pos: number[] = [];
  const at = (u: number, side: number) => {
    const p = curve.getPointAt(Math.min(u, 1) % (closed ? 1 : 2));
    const d = curve.getTangentAt(Math.min(u, 1) % (closed ? 1 : 2));
    const x = p.x - d.z * side;
    const z = p.z + d.x * side;
    return [x, t.height(x, z) + lift, z];
  };
  const quad = (u0: number, u1: number, s0: number, s1: number) => {
    const q = [at(u0, s0), at(u0, s1), at(u1, s0), at(u1, s1)];
    for (const v of [q[0], q[2], q[1], q[1], q[2], q[3]]) pos.push(...v);
  };
  const len = curve.getLength();
  for (let i = 0; i < n; i++) {
    const a = i / n;
    const b = (i + 1) / n;
    if (where) {
      const t0 = curve.getTangentAt(a % 1);
      const t1 = curve.getTangentAt(b % 1);
      if (!where(t0.angleTo(t1) / (len / n))) continue;
    }
    if (edges) {
      quad(a, b, width / 2, width / 2 - edges);
      quad(a, b, -width / 2 + edges, -width / 2);
    } else quad(a, b, width / 2, -width / 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// --- APEX F1 -------------------------------------------------------------------------------------------------------
// One authored centreline (island-local metres at radius 175; the front, −x, faces the marina and the ship). Every
// circuit surface (asphalt, edge lines, kerbs, gravel, barriers, start line) is extruded from the same arc-length
// samples and set on the plateau plane, which the terrain is graded to exactly: no gaps, overlaps or floating strips.
export const APEX_TRACK: [number, number][] = [
  [-78, -60],
  [-78, 20],
  [-76, 80],
  [-60, 108],
  [-32, 113],
  [-18, 88],
  [-22, 55],
  [-4, 30],
  [16, 40],
  [36, 68],
  [52, 50],
  [48, 0],
  [44, -60],
  [28, -100],
  [-5, -116],
  [-42, -110],
  [-68, -93],
];
/** The pit lane: off the circuit before the main straight, alongside it on the sea side, back on after it. */
const APEX_PIT: [number, number][] = [
  [-74, -92],
  [-86, -72],
  [-95, -50],
  [-95, 40],
  [-90, 66],
  [-77, 86],
];
export const TRACK_HALF = 6.5;
const PIT_HALF = 4.5;

/** The plateau's level: a plane rising 2 % towards the ridge (drainage; the circuit's gentle elevation change). */
export function apexLevel(x: number, k: number) {
  return 6 + 0.02 * (x / k + 80);
}

type Sample = { x: number; z: number; nx: number; nz: number; curv: number; s: number };
/** Arc-length samples (every ~1.5 m) of a centripetal Catmull–Rom path: position, left normal, smoothed curvature. */
export function samplePath(points: [number, number][], closed: boolean, k: number): Sample[] {
  const curve = new CatmullRomCurve3(
    points.map(([x, z]) => new Vector3(x * k, 0, z * k)),
    closed,
    "centripetal",
  );
  const n = Math.round(curve.getLength() / 1.5);
  const pts = curve.getSpacedPoints(n);
  if (closed) pts.pop(); // the last equals the first
  const m = pts.length;
  const at = (i: number) => pts[closed ? (i + m) % m : Math.min(m - 1, Math.max(0, i))];
  const raw = pts.map((_, i) => {
    const a = at(i - 1);
    const b = at(i + 1);
    const h0 = Math.atan2(at(i).z - a.z, at(i).x - a.x);
    const h1 = Math.atan2(b.z - at(i).z, b.x - at(i).x);
    return Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)) / (a.distanceTo(b) / 2 || 1);
  });
  return pts.map((p, i) => {
    const a = at(i - 1);
    const b = at(i + 1);
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const tl = Math.hypot(tx, tz) || 1;
    let curv = 0; // averaged over ±12 m: corners as a whole, not per sample
    for (let j = -8; j <= 8; j++) curv += raw[closed ? (i + j + m) % m : Math.min(m - 1, Math.max(0, i + j))];
    return { x: p.x, z: p.z, nx: -tz / tl, nz: tx / tl, curv: curv / 17, s: i * 1.5 };
  });
}

/** Distance from (x, z) to a sampled path, and whether (x, z) is inside it (closed paths). */
function pathQuery(path: Sample[], x: number, z: number) {
  let d = Infinity;
  let inside = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const a = path[j];
    const b = path[i];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1)));
    d = Math.min(d, Math.hypot(x - a.x - vx * t, z - a.z - vz * t));
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return { d, inside };
}

/** 1 a rectangle (x0..x1, z0..z1), easing to 0 over `soft` metres outside it. */
const rect = (x: number, z: number, x0: number, x1: number, z0: number, z1: number, soft: number) =>
  smooth(soft, 0, Math.max(x0 - x, x - x1, 0)) * smooth(soft, 0, Math.max(z0 - z, z - z1, 0));

/** Where APEX's ground is graded to the plateau plane: the circuit and its infield, a 26 m safety margin round it
 * (run-off, gravel, barriers), the pit lane, pits, paddock and the marina road; eased out over ~34 m (embankments). */
function apexPlateau(k: number) {
  const track = samplePath(APEX_TRACK, true, k);
  const pit = samplePath(APEX_PIT, false, k);
  return (x: number, z: number) => {
    const sites = Math.max(
      rect(x, z, -152 * k, -96 * k, -62 * k, 72 * k, 30 * k), // pits, tower, paddock
      rect(x, z, -44 * k, 0, -78 * k, -18 * k, 24 * k), // engineering hub in the infield
    );
    if (x < -200 * k || x > 110 * k || Math.abs(z) > 170 * k) return sites;
    const t = pathQuery(track, x, z);
    const course = t.inside ? 1 : smooth(60 * k, 26 * k, t.d);
    const lane = smooth(40 * k, 14 * k, pathQuery(pit, x, z).d);
    return Math.max(course, lane, sites);
  };
}

/** Flat strips between signed offsets `a` and `b` from a sampled path (left +), on the plateau plane + `lift`, only where
 * `keep(sample)`. Shared cross-sections: consecutive quads meet exactly. */
function strip(
  path: Sample[],
  a: number,
  b: number,
  lift: number,
  k: number,
  { closed = true, keep = () => true }: { closed?: boolean; keep?: (s: Sample, i: number) => boolean } = {},
) {
  const pos: number[] = [];
  const vert = (s: Sample, o: number) => {
    const x = s.x + s.nx * o;
    const z = s.z + s.nz * o;
    return [x, apexLevel(x, k) + lift, z];
  };
  const last = closed ? path.length : path.length - 1;
  for (let i = 0; i < last; i++) {
    const s0 = path[i];
    const s1 = path[(i + 1) % path.length];
    if (!keep(s0, i) || !keep(s1, i + 1)) continue;
    const q = [vert(s0, a), vert(s0, b), vert(s1, a), vert(s1, b)];
    const order = a > b ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]; // upward-facing either way
    for (const v of order) pos.push(...q[v]);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** A vertical wall `h` high along offset `o` of a path (both faces), where `keep`. */
function wall(path: Sample[], o: number, h: number, k: number, keep: (s: Sample) => boolean) {
  const pos: number[] = [];
  for (let i = 0; i < path.length; i++) {
    const s0 = path[i];
    const s1 = path[(i + 1) % path.length];
    if (!keep(s0) || !keep(s1)) continue;
    const x0 = s0.x + s0.nx * o;
    const z0 = s0.z + s0.nz * o;
    const x1 = s1.x + s1.nx * o;
    const z1 = s1.z + s1.nz * o;
    const y0 = apexLevel(x0, k);
    const y1 = apexLevel(x1, k);
    const q = [
      [x0, y0, z0],
      [x1, y1, z1],
      [x0, y0 + h, z0],
      [x1, y1 + h, z1],
    ];
    for (const v of [0, 1, 2, 2, 1, 3, 0, 2, 1, 1, 2, 3]) pos.push(...q[v]);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Runs of `flag` shorter than `min` samples cleared, so kerbs and gravel are whole corners, never stray patches. */
function runs(flags: boolean[], min: number) {
  const out = [...flags];
  const m = flags.length;
  const start = flags.findIndex((f) => !f);
  if (start < 0) return out;
  for (let n = 0; n < m;) {
    const i = (start + n) % m;
    if (!out[i]) {
      n++;
      continue;
    }
    let len = 0;
    while (len < m && out[(i + len) % m]) len++;
    if (len < min) for (let j = 0; j < len; j++) out[(i + j) % m] = false;
    n += len;
  }
  return out;
}

/** The circuit's surfaces: asphalt, painted edges, kerbs in alternating 3 m red and white, gravel traps and tyre
 * barriers on the outside of the corners, the chequered start line, the pit lane and pit wall. */
function circuit(k: number): Part[] {
  const track = samplePath(APEX_TRACK, true, k);
  const pit = samplePath(APEX_PIT, false, k);
  const kerb = runs(
    track.map((s) => Math.abs(s.curv) > 0.012),
    12,
  );
  const trap = runs(
    track.map((s) => Math.abs(s.curv) > 0.02),
    14,
  );
  const half = TRACK_HALF * k;
  const parts: Part[] = [
    { geo: strip(track, -half, half, 0.1, k), mat: "asphalt" },
    { geo: strip(track, half - 0.55, half - 0.2, 0.1, k), mat: "line" },
    { geo: strip(track, -half + 0.2, -half + 0.55, 0.1, k), mat: "line" },
  ];
  // Kerbs on both edges through each corner, banded red/white every 3 m.
  for (const [band, mat] of [
    [0, "kerb"],
    [1, "line"],
  ] as const) {
    const keep = (s: Sample, i: number) => kerb[i % track.length] && Math.floor(s.s / 3) % 2 === band;
    parts.push(
      { geo: strip(track, half, half + 1.6, 0.1, k, { keep }), mat },
      { geo: strip(track, -half - 1.6, -half, 0.1, k, { keep }), mat },
    );
  }
  // Gravel and a tyre barrier on the outside of each corner (left turn: outside is the right, negative offsets).
  const outside = (sign: 1 | -1) => (s: Sample, i: number) =>
    trap[i % track.length] && Math.sign(s.curv) === -sign;
  for (const sign of [1, -1] as const) {
    const o0 = sign * (half + 1.6);
    const o1 = sign * (half + 12);
    parts.push(
      {
        geo: strip(track, Math.min(o0, o1), Math.max(o0, o1), 0.06, k, { keep: outside(sign) }),
        mat: "gravel",
      },
      {
        geo: wall(track, sign * (half + 17), 1.2, k, (s) => outside(sign)(s, track.indexOf(s))),
        mat: "barrier",
      },
    );
  }
  // The start line: a chequered band across the main straight, halfway along it.
  const start = track.reduce((best, s) => (Math.abs(s.z - 20 * k) < Math.abs(best.z - 20 * k) ? s : best));
  for (let i = 0; i < 14; i++)
    for (let row = 0; row < 2; row++)
      if ((i + row) % 2 === 0) {
        const o = -half + (i + 0.5) * ((2 * half) / 14);
        const x = start.x + start.nx * o;
        const z = start.z + start.nz * o + row * 0.95 - 0.5;
        parts.push({
          geo: box((2 * half) / 14, 0.04, 0.95),
          mat: "line",
          at: [x, apexLevel(x, k) + 0.12, z],
        });
      }
  // The pit lane, its painted edge, and the pit wall between it and the straight.
  parts.push(
    { geo: strip(pit, -PIT_HALF * k, PIT_HALF * k, 0.1, k, { closed: false }), mat: "asphalt" },
    { geo: strip(pit, -PIT_HALF * k, -PIT_HALF * k + 0.3, 0.1, k, { closed: false }), mat: "line" },
  );
  const wx = -87.5 * k;
  parts.push({ geo: box(0.6, 1.1, 88 * k), mat: "concrete", at: [wx, apexLevel(wx, k) + 0.55, -4 * k] });
  return parts;
}

/** A covered grandstand facing +x: stepped concrete tiers with red seat rows, back wall, a cantilevered roof on raked
 * steel trusses and columns; `len` long along z. */
function grandstand(len: number, x: number, z: number, k: number, yaw = 0): Part[] {
  const y = apexLevel(x, k);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const at = (dx: number, dy: number, dz: number): [number, number, number] => [
    x + dx * c + dz * s,
    y + dy,
    z - dx * s + dz * c,
  ];
  const parts: Part[] = [];
  for (let i = 0; i < 10; i++) {
    parts.push(
      {
        geo: box(1.2, 0.6 * (i + 1), len),
        mat: "concrete",
        at: at(-i * 1.2, 0.3 * (i + 1), 0),
        rot: [0, yaw, 0],
      },
      {
        geo: box(0.45, 0.45, len - 2),
        mat: "red",
        at: at(-i * 1.2 + 0.2, 0.6 * (i + 1) + 0.22, 0),
        rot: [0, yaw, 0],
      },
    );
  }
  parts.push({ geo: box(0.5, 9, len), mat: "concrete", at: at(-12.4, 4.5, 0), rot: [0, yaw, 0] });
  for (let j = 0; j <= Math.floor(len / 12); j++) {
    const dz = -len / 2 + j * (len / Math.floor(len / 12));
    parts.push(
      { geo: box(0.4, 14, 0.4), mat: "steel", at: at(-12.6, 7, dz), rot: [0, yaw, 0] },
      { geo: box(17, 0.5, 0.4), mat: "steel", at: at(-5, 13.6, dz), rot: [0, yaw, 0.08] },
    );
  }
  parts.push({ geo: box(18, 0.25, len + 2), mat: "white", at: at(-5, 14, 0), rot: [0, yaw, 0.08] });
  return parts;
}

/** The pit building: ground-floor garages opening onto the pit lane (+x), columns under a deep first-floor balcony,
 * a glazed hospitality floor set back, a roof slab overhanging the lane, the one red accent band; `len` along z. */
function pitBuilding(xFront: number, z0: number, z1: number, k: number): Part[] {
  const len = z1 - z0;
  const zc = (z0 + z1) / 2;
  const y = apexLevel(xFront, k);
  const parts: Part[] = [
    { geo: box(18, 6, len), mat: "white", at: [xFront - 9, y + 3, zc] },
    { geo: box(14, 4.6, len - 2), mat: "glass", at: [xFront - 9 - 1, y + 8.3, zc] },
    { geo: box(4, 0.4, len), mat: "concrete", at: [xFront + 1.2, y + 6.2, zc] }, // balcony
    { geo: box(0.15, 1.1, len), mat: "glass", at: [xFront + 3.1, y + 6.95, zc] }, // its glass balustrade
    { geo: box(25, 0.8, len + 4), mat: "steel", at: [xFront - 7.5, y + 11, zc] }, // roof, 5 m over the lane side
    { geo: box(0.3, 0.7, len + 4), mat: "red", at: [xFront + 5, y + 11.2, zc] },
  ];
  // Garages: a recessed dark door per bay, piers between them.
  const bays = Math.floor(len / 7);
  for (let i = 0; i < bays; i++) {
    const z = z0 + (i + 0.5) * (len / bays);
    parts.push({ geo: box(0.3, 4.4, len / bays - 1.4), mat: "darkglass", at: [xFront + 0.05, y + 2.3, z] });
    if (i % 2 === 0) parts.push({ geo: cyl(0.3, 10.6, 10), mat: "steel", at: [xFront + 4.6, y + 5.3, z] });
  }
  // Roof plant, so the roof reads as a working building from the ridge.
  for (let i = 0; i < 4; i++)
    parts.push({
      geo: box(4, 1.6, 6),
      mat: "cladding",
      at: [xFront - 12, y + 12.2, z0 + (i + 0.5) * (len / 4)],
    });
  return parts;
}

/** A two-storey team building: a glazed ground floor, a clad upper floor cantilevered over the entrance, a roof slab
 * with overhang on columns. Faces +x. */
function teamBuilding(x: number, z: number, k: number, wide = 20): Part[] {
  const y = apexLevel(x, k);
  return [
    { geo: box(12, 4.2, wide), mat: "glass", at: [x, y + 2.1, z] },
    { geo: box(14, 4, wide), mat: "cladding", at: [x + 1, y + 6.2, z] },
    { geo: box(17, 0.5, wide + 3), mat: "white", at: [x + 1.5, y + 8.45, z] },
    ...[-1, 1].map((sz): Part => ({
      geo: cyl(0.25, 8.2, 8),
      mat: "steel",
      at: [x + 7.6, y + 4.1, z + sz * (wide / 2)],
    })),
  ];
}

/** APEX F1: the circuit, pit building and lane, race-control tower, paddock with team buildings, grandstands and the
 * engineering hub (workshop and wind tunnel), all on the graded plateau. */
function motorsport(t: Terrain): Part[] {
  const k = t.radius / 175;
  const parts = circuit(k);
  // Pits and race control along the main straight, on the sea side of the pit lane.
  parts.push(...pitBuilding(-100 * k, -46 * k, 46 * k, k));
  const [rx, rz] = [-108 * k, 60 * k];
  const ry = apexLevel(rx, k);
  // The race-control tower: a round shaft in red and white bands under a glazed control room (the landmark, as in the
  // reference). The downloaded air-traffic-control tower was tried here and read as an airport, so not used.
  for (let i = 0; i < 6; i++)
    parts.push({
      geo: new CylinderGeometry(4.2, 4.6, 5, 20),
      mat: i % 2 ? "red" : "white",
      at: [rx, ry + 2.5 + i * 5, rz],
    });
  parts.push(
    { geo: new CylinderGeometry(7.5, 6.5, 6, 24), mat: "glass", at: [rx, ry + 33, rz] },
    { geo: new CylinderGeometry(8.6, 8.6, 0.8, 24), mat: "steel", at: [rx, ry + 36.4, rz] },
    { geo: new CylinderGeometry(9.2, 9.2, 0.3, 24), mat: "concrete", at: [rx, ry + 30, rz] }, // the viewing ring
    { geo: cyl(0.3, 8, 6), mat: "steel", at: [rx, ry + 40.8, rz] },
  );
  // The paddock behind the pits: an apron and five team buildings.
  parts.push({
    geo: box(32 * k, 0.3, 100 * k),
    mat: "asphalt",
    at: [-136 * k, apexLevel(-136 * k, k) + 0.15, -4 * k],
  });
  for (let i = 0; i < 5; i++) parts.push(...teamBuilding(-140 * k, (-44 + i * 21) * k, k, 16));
  // Grandstands: one in the infield facing the main straight, one beyond the hairpin.
  parts.push(...grandstand(70 * k, -58 * k, -10 * k, k, Math.PI));
  parts.push(...grandstand(40 * k, -50 * k, 130 * k, k, Math.PI / 2));
  // The engineering hub in the infield: a clad workshop with a glazed band, a wind-tunnel hall, a service yard.
  const [hx, hz] = [-22 * k, -48 * k];
  const hy = apexLevel(hx, k);
  parts.push(
    { geo: box(26, 10, 30), mat: "cladding", at: [hx, hy + 5, hz] },
    { geo: box(26.4, 2.2, 30.4), mat: "glass", at: [hx, hy + 7.6, hz] },
    { geo: box(28, 0.6, 32), mat: "white", at: [hx, hy + 10.3, hz] },
    {
      geo: new CylinderGeometry(6.5, 6.5, 40, 20, 1, false, 0, Math.PI),
      mat: "steel",
      at: [hx + 6, hy, hz + 30],
      rot: [0, 0, Math.PI / 2],
    },
    { geo: box(30, 0.2, 22), mat: "asphalt", at: [hx - 2, hy + 0.1, hz - 26] },
  );
  return parts;
}

/** A Japanese hall: stone podium, dark timber body, two tiers of tiled hipped roofs with wide eaves. */
function hall(w: number, d: number, x: number, y: number, z: number, yaw = 0): Part[] {
  return [
    { geo: box(w + 4, 1.4, d + 4), mat: "stone", at: [x, y + 0.7, z], rot: [0, yaw, 0] },
    { geo: box(w, 7, d), mat: "darkwood", at: [x, y + 4.9, z], rot: [0, yaw, 0] },
    { geo: hip(w * 1.35, d * 1.45, 2.4, 0.55), mat: "tiles", at: [x, y + 9.4, z], rot: [0, yaw, 0] },
    { geo: box(w * 0.8, 3, d * 0.75), mat: "darkwood", at: [x, y + 11.6, z], rot: [0, yaw, 0] },
    { geo: hip(w * 1.1, d * 1.15, 4.2, 0.3), mat: "tiles", at: [x, y + 15, z], rot: [0, yaw, 0] },
  ];
}

/** A stone lantern. */
const lantern = (x: number, y: number, z: number): Part[] => [
  { geo: cyl(0.35, 1.6, 8), mat: "stone", at: [x, y + 0.8, z] },
  { geo: box(1.2, 0.9, 1.2), mat: "stone", at: [x, y + 2, z] },
  { geo: new ConeGeometry(1.1, 0.7, 4), mat: "stone", at: [x, y + 2.8, z], rot: [0, Math.PI / 4, 0] },
];

/** ReConnect: a temple compound on its terrace (pagoda, main hall, side halls round a gravel court), a gate, a
 * garden by the shore with a pond, arched bridges and lanterns, a stone path down to the pier. */
function japanese(t: Terrain, props: Props): Part[] {
  const r = t.radius;
  const f = FRONT.japanese;
  const [cx, cz] = [f * r * 0.2, -r * 0.05];
  const y = 24;
  const parts: Part[] = [
    ...hall(30, 18, cx - f * 14, y, cz + 20),
    ...hall(16, 12, cx + f * 22, y, cz + 30, Math.PI / 2),
    ...hall(16, 12, cx + f * 24, y, cz - 32, Math.PI / 2),
    ...hall(12, 10, cx - f * 34, y, cz - 4),
    { geo: box(4, 0.3, 60), mat: "stone", at: [cx + f * 8, y + 0.15, cz], rot: [0, 0, 0] }, // the court's paved axis
  ];
  // The pagoda (Sketchfab "Japanese Temple", CC-BY), 45 m, its entrance facing the sea, and the gate on the terrace
  // edge (Sketchfab "Japanese Torii Gate", CC-BY) on the axis down to the shore.
  props.temple.push(place("temple", cx - f * 4, y, cz - 26, (f * Math.PI) / 2, 45));
  const gx = cx + f * r * 0.22;
  props.torii.push(place("torii", gx, y, cz, 0, 13));
  // The shore garden: pond, two arched wooden bridges, lanterns.
  const [px, pz] = [f * r * 0.62, r * 0.22];
  const py = 3.2;
  parts.push(
    { geo: cyl(18, 0.3, 40), mat: "water", at: [px, py + 0.1, pz] },
    {
      geo: new TorusGeometry(7, 0.8, 8, 24, Math.PI),
      mat: "vermilion",
      at: [px, py + 0.2, pz - 5],
      rot: [0, Math.PI / 2, 0],
    },
    {
      geo: new TorusGeometry(5, 0.6, 8, 20, Math.PI),
      mat: "wood",
      at: [px + 8, py + 0.2, pz + 7],
      rot: [0, 0.4, 0],
    },
    {
      geo: ribbon(
        t,
        [
          [px, pz - 22],
          [(px + gx) / 2, (pz + cz) / 2 - 10],
          [gx + f * 6, cz],
        ],
        3,
        0.15,
        { closed: false, n: 50 },
      ),
      mat: "stone",
    },
  );
  for (const [dx, dz] of [
    [-14, 10],
    [10, -16],
    [17, 13],
    [-15, -13],
    [0, 22],
  ] as const)
    parts.push(...lantern(px + dx, py, pz + dz));
  return parts;
}

/** A wellness pavilion: timber on stilts over the water, a low, deep, overhanging planted roof (as in the reference). */
function pavilion(w: number, d: number, x: number, z: number, yaw: number): Part[] {
  const deck = 1.9;
  const parts: Part[] = [
    { geo: box(w + 3, 0.5, d + 3), mat: "timber", at: [x, deck, z], rot: [0, yaw, 0] },
    { geo: box(w, 4.2, d), mat: "timber", at: [x, deck + 2.3, z], rot: [0, yaw, 0] },
    {
      geo: box(w * 0.9, 2.6, 0.3),
      mat: "glass",
      at: [x - Math.sin(yaw) * 0, deck + 2.2, z + 0],
      rot: [0, yaw, 0],
    },
    { geo: hip(w + 6, d + 6, 1.4, 0.88), mat: "thatch", at: [x, deck + 5.1, z], rot: [0, yaw, 0] },
  ];
  for (const [a, b] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const)
    parts.push({ geo: cyl(0.25, 4, 6), mat: "darkwood", at: [x + a * w * 0.45, -0.1, z + b * d * 0.45] });
  return parts;
}

/** Healio: timber pavilions over a forest lagoon joined by boardwalks, a music pavilion on the hill, a viewpoint. */
function wellness(t: Terrain): Part[] {
  const r = t.radius;
  const f = FRONT.wellness;
  const [cx, cz] = [f * r * 0.36, r * 0.02];
  const parts: Part[] = [
    {
      geo: new PlaneGeometry(r * 0.66, r * 0.52).rotateX(-Math.PI / 2),
      mat: "water",
      at: [cx, 1.2, cz],
      rot: [0, 0.2, 0],
    },
  ];
  const spots: [number, number, number, number, number][] = [
    [-18, -22, 20, 14, 0.15],
    [12, -26, 18, 12, -0.1],
    [26, 2, 16, 20, 0.25],
    [-8, 6, 24, 14, -0.05],
    [-34, 12, 16, 12, 0.3],
    [6, 30, 20, 12, 0.1],
  ];
  for (const [dx, dz, w, d, yaw] of spots) parts.push(...pavilion(w, d, cx + f * dx, cz + dz, yaw));
  // Boardwalks between them and to the shore.
  const walk: [number, number][] = [
    [cx + f * 50, cz - 20],
    [cx + f * 12, cz - 4],
    [cx + f * -8, cz + 18],
    [cx + f * -30, cz + 30],
  ];
  parts.push({
    geo: ribbon({ ...t, height: () => 1.2 }, walk, 3, 1.0, { closed: false, n: 50 }),
    mat: "timber",
  });
  parts.push({
    geo: ribbon(
      { ...t, height: () => 1.2 },
      [
        [cx + f * 12, cz - 4],
        [cx + f * 18, cz - 40],
      ],
      3,
      1.0,
      { closed: false, n: 20 },
    ),
    mat: "timber",
  });
  // A music pavilion on the slope above: a timber shell over an open stage, terraced lawn seating below it.
  const [mx, mz] = [-f * r * 0.02, -r * 0.4];
  const my = t.height(mx, mz);
  parts.push(
    {
      geo: new SphereGeometry(11, 24, 12, 0, Math.PI, 0, Math.PI / 2),
      mat: "timber",
      at: [mx, my + 0.3, mz],
      rot: [0, f < 0 ? -Math.PI / 2 : Math.PI / 2, 0],
    },
    { geo: box(16, 1, 14), mat: "stone", at: [mx, my + 0.5, mz] },
  );
  // A viewpoint deck on the headland.
  const [vx, vz] = [-f * r * 0.1, r * 0.62];
  parts.push({ geo: box(16, 0.6, 10), mat: "timber", at: [vx, t.height(vx, vz) + 1, vz] });
  return parts;
}

/** A long campus building along an arc: storeys stepping back (terraced, as in the reference), clad, glazed bands. */
function curvedWing(
  cx: number,
  cz: number,
  radius: number,
  from: number,
  to: number,
  y: number,
  storeys: number,
): Part[] {
  const parts: Part[] = [];
  const segs = Math.max(3, Math.round((Math.abs(to - from) * radius) / 14));
  for (let i = 0; i < segs; i++) {
    const a = from + ((i + 0.5) / segs) * (to - from);
    const len = (Math.abs(to - from) * radius) / segs + 0.6;
    const x = cx + Math.cos(a) * radius;
    const z = cz + Math.sin(a) * radius;
    for (let s = 0; s < storeys; s++) {
      const depth = 18 - s * 3;
      parts.push({
        geo: box(len, 4, depth),
        mat: s % 2 ? "glass" : "cladding",
        at: [x, y + 2 + s * 4, z],
        rot: [0, -a, 0],
      });
    }
    parts.push({
      geo: box(len, 0.6, 18 - storeys * 3 + 3),
      mat: "steel",
      at: [x, y + storeys * 4 + 0.3, z],
      rot: [0, -a, 0],
    });
  }
  return parts;
}

/** Grant Agent System: a hillside innovation campus: curved, terraced laboratory wings on two levels, a round
 * centre with a copper dome (the focal point), glazed bridges between them, landscaped paths, a road to the pier. */
function research(t: Terrain): Part[] {
  const r = t.radius;
  const f = FRONT.research;
  const [ux, uz] = [f * r * 0.1, r * 0.02];
  const [lx, lz] = [f * r * 0.46, 0];
  const parts: Part[] = [
    // The centre: a round hall under a shallow copper dome.
    { geo: cyl(16, 10, 32), mat: "glass", at: [ux, 22 + 5, uz] },
    {
      geo: new SphereGeometry(18, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1),
      mat: "copper",
      at: [ux, 32, uz],
    },
    // Wings curving round it on the upper terrace and down on the lower one.
    ...curvedWing(ux, uz, 44, 0.6, 2.4, 22, 4),
    ...curvedWing(ux, uz, 44, -2.4, -0.7, 22, 3),
    ...curvedWing(lx - f * 30, lz, 62, -0.6, 0.6, 9, 5),
  ];
  // Glazed bridges from the centre to the wings and down the hill.
  for (const a of [1.5, -1.5, 0])
    parts.push({
      geo: box(3.4, 3.4, 30),
      mat: "glass",
      at: [ux + Math.cos(a) * 28, a === 0 ? 18 : 28, uz + Math.sin(a) * 28],
      rot: [a === 0 ? 0.35 * f : 0, Math.PI / 2 - a, 0],
    });
  // Paths and the road down to the pier.
  parts.push(
    {
      geo: ribbon(
        t,
        [
          [ux, uz + 60],
          [(ux + lx) / 2, uz + 40],
          [lx + f * 20, lz + 30],
          [lx + f * 60, lz + 10],
        ],
        7,
        0.15,
        { closed: false, n: 60 },
      ),
      mat: "asphalt",
    },
    {
      geo: ribbon(
        t,
        [
          [ux - f * 30, uz - 50],
          [ux + f * 10, uz - 40],
          [lx, lz - 50],
        ],
        3,
        0.15,
        { closed: false, n: 40 },
      ),
      mat: "stone",
    },
  );
  return parts;
}

const ARCHITECTURE: Record<IslandTheme, (t: Terrain, props: Props) => Part[]> = {
  motorsport,
  japanese,
  wellness,
  research,
};
const SEEDS: Record<IslandTheme, number> = { motorsport: 3, japanese: 9, wellness: 17, research: 23 };
/** Vegetation per theme: species, counts and tones (forest edges, and gardens with `inBuilt`). */
/** Vegetation per theme: procedural species, or a downloaded model (`model`: placed by the same rules, `height` m). */
type Flora = {
  species: Species;
  count: number;
  tones: string[];
  inBuilt?: boolean;
  model?: "palm" | "sakura";
  /** Only within this share of the district's radius of its middle. */
  within?: number;
};
const FLORA: Record<IslandTheme, Flora[]> = {
  // Models only (owner, 2026-10-30: no cone or blob trees); the island's own shrubs, ferns and ground cover are planted
  // island-wide by geography (`plantWild`).
  motorsport: [
    { species: "palm", count: 40, tones: [], model: "palm" }, // along the embankments and the paddock edge
    { species: "palm", count: 45, tones: [], inBuilt: true, model: "palm" },
  ],
  japanese: [
    { species: "broadleaf", count: 70, tones: [], inBuilt: true, model: "sakura" }, // cherry blossom in the gardens
    // A few along the forest edges close round the quarter (owner, 2026-11-02: cherries belong to ReConnect, not
    // scattered over the mountain).
    { species: "broadleaf", count: 25, tones: [], model: "sakura", within: 0.75 },
  ],
  wellness: [
    { species: "palm", count: 70, tones: [], model: "palm" }, // the tropical coast and forest edges
    { species: "palm", count: 50, tones: [], inBuilt: true, model: "palm" }, // round the lagoon
  ],
  research: [],
};

/**
 * The terrain sampled once onto a grid (`step` m) over the whole island and its shelf, height read back bilinearly:
 * every later sample (mesh, forest mask, trees, buildings) is a lookup, not the full noise stack (about 5× faster to
 * build; 2 m is well under the mesh spacing).
 */
function cached(
  t: Terrain,
  step = 2,
  shape?: (grid: Float32Array, n: number, half: number, step: number) => void,
): Terrain {
  const half = t.radius * 1.5;
  const n = Math.ceil((2 * half) / step) + 1;
  const grid = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) grid[j * n + i] = t.height(-half + i * step, -half + j * step);
  shape?.(grid, n, half, step);
  const height = (x: number, z: number) => {
    const fx = (x + half) / step;
    const fz = (z + half) / step;
    if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return t.height(x, z);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const a = grid[j * n + i];
    const b = grid[j * n + i + 1];
    const c = grid[(j + 1) * n + i];
    const d = grid[(j + 1) * n + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return { ...t, height };
}

/**
 * Rain on the island (owner, 2026-11-02: natural landforms, erosion-like detail, no repeated rounded hills): droplets
 * run down the height grid from random places, picking up sediment where they run fast and steep and dropping it where
 * they slow, so slopes gain gullies and spurs and their feet small debris fans. `mask` (0 … 1 by place) scales every
 * change: the districts, the quay, the roads, the harbour and the shore are left exactly as graded. Each cell moves at
 * most 10 m. Deterministic (hash), ≈ 0.2 s.
 */
function erode(
  grid: Float32Array,
  n: number,
  half: number,
  step: number,
  seed: number,
  mask: (x: number, z: number, h: number) => number,
) {
  const original = grid.slice();
  const weight = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) weight[j * n + i] = mask(-half + i * step, -half + j * step, grid[j * n + i]);
  const heightAt = (x: number, z: number) => {
    const i = Math.floor(x);
    const j = Math.floor(z);
    const u = x - i;
    const v = z - j;
    const k = j * n + i;
    return {
      h:
        grid[k] * (1 - u) * (1 - v) +
        grid[k + 1] * u * (1 - v) +
        grid[k + n] * (1 - u) * v +
        grid[k + n + 1] * u * v,
      gx: (grid[k + 1] - grid[k]) * (1 - v) + (grid[k + n + 1] - grid[k + n]) * v,
      gz: (grid[k + n] - grid[k]) * (1 - u) + (grid[k + n + 1] - grid[k + 1]) * u,
    };
  };
  const change = (x: number, z: number, amount: number) => {
    const i = Math.floor(x);
    const j = Math.floor(z);
    const u = x - i;
    const v = z - j;
    for (const [k, w] of [
      [j * n + i, (1 - u) * (1 - v)],
      [j * n + i + 1, u * (1 - v)],
      [(j + 1) * n + i, (1 - u) * v],
      [(j + 1) * n + i + 1, u * v],
    ] as const)
      grid[k] += amount * w * weight[k];
  };
  const DROPS = 120000;
  for (let d = 0; d < DROPS; d++) {
    let x = 1 + hash(d, 1, seed + 91) * (n - 3);
    let z = 1 + hash(d, 2, seed + 91) * (n - 3);
    if (weight[Math.floor(z) * n + Math.floor(x)] < 0.5) continue;
    let dx = 0;
    let dz = 0;
    let speed = 1;
    let water = 1;
    let sediment = 0;
    for (let s = 0; s < 40; s++) {
      const here = heightAt(x, z);
      // Inertia: the drop keeps some of its way, turning downhill.
      dx = dx * 0.1 - here.gx * 0.9;
      dz = dz * 0.1 - here.gz * 0.9;
      const len = Math.hypot(dx, dz);
      if (len < 1e-6) break;
      dx /= len;
      dz /= len;
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 1 || nz < 1 || nx >= n - 2 || nz >= n - 2) break;
      const drop = heightAt(nx, nz).h - here.h; // negative going down
      const capacity = Math.max(-drop, 0.02) * speed * water * 8;
      if (sediment > capacity || drop > 0) {
        // Uphill or overloaded: it leaves some of its load here (filling the hollow it reached when climbing).
        const put = drop > 0 ? Math.min(drop, sediment) : (sediment - capacity) * 0.3;
        sediment -= put;
        change(x, z, put);
      } else {
        const take = Math.min((capacity - sediment) * 0.5, -drop);
        sediment += take;
        change(x, z, -take);
      }
      speed = Math.sqrt(Math.max(0, speed * speed + -drop * 4));
      water *= 0.97;
      x = nx;
      z = nz;
    }
  }
  for (let k = 0; k < grid.length; k++)
    grid[k] = original[k] + Math.max(-10, Math.min(10, grid[k] - original[k]));
}

/**
 * Where the CC0 rock models go (island-local transforms): boulders (Poly Haven "Namaqualand Boulder 02", ~2.7 m)
 * along the steep, rocky stretches of shore and heaped on the islets; rock faces (Poly Haven "Mountainside", a
 * 10 m cliff panel) set into the summit's slopes facing out, so the peak shows bare crags through the forest.
 */
function rocks(t: Terrain, seed: number, props: Props, count = 140) {
  const boulders = props.boulder;
  const r = t.radius;
  const slope = (x: number, z: number) =>
    Math.hypot(t.height(x + 2, z) - t.height(x - 2, z), t.height(x, z + 2) - t.height(x, z - 2)) / 4;
  for (let k = 0, start = boulders.length; boulders.length - start < count && k < count * 40; k++) {
    const a = hash(k, 21, seed) * Math.PI * 2;
    const d = r * (0.8 + 0.5 * hash(k, 22, seed));
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const y = t.height(x, z);
    const islet = d > r * 1.05 && y > -0.5;
    const rockyShore = y > -1.2 && y < 10 && slope(x, z) > 0.45 && t.built(x, z) < 0.05;
    if (!islet && !rockyShore) continue;
    const s = (islet ? 3.5 : 1.5) + hash(k, 23, seed) * (islet ? 4 : 3.5);
    boulders.push(
      new Matrix4().compose(
        new Vector3(x, y - 0.6 * s, z),
        new Quaternion().setFromEuler(
          new Euler(hash(k, 24, seed) * 0.6, hash(k, 25, seed) * 6.28, hash(k, 26, seed) * 0.6),
        ),
        new Vector3(s, s * (0.7 + 0.5 * hash(k, 27, seed)), s),
      ),
    );
  }
  const crags = props.crag;
  const p = t.peak;
  if (p)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + hash(i, 31, seed);
      const d = p.base * (0.08 + 0.32 * hash(i, 32, seed));
      const x = p.x + Math.cos(a) * d;
      const z = p.z + Math.sin(a) * d;
      const s = 2.6 + 2 * hash(i, 33, seed); // the panel is ~10 m: 26–46 m wide
      const ys = 0.9 + 0.5 * hash(i, 34, seed);
      crags.push(
        new Matrix4().compose(
          // Mostly buried: only the upper third or so breaks out of the slope and the canopy.
          new Vector3(x, t.height(x, z) - 6.2 * s * ys, z),
          // Facing out from the summit (the panel's face is its −z side).
          new Quaternion().setFromEuler(new Euler(0, Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI, 0)),
          new Vector3(s, s * ys, s),
        ),
      );
    }
}

/**
 * Each district theme's grading in its own frame (the levels it was designed at; a district's `rise` lifts them):
 * where its ground is built on, and the ground there.
 */
const GRADING: Record<
  IslandTheme,
  (r: number) => {
    built: (x: number, z: number) => number;
    grade: (h: number, x: number, z: number) => number;
  }
> = {
  // The circuit, pits, paddock and engineering hub on one gentle plane (`apexLevel`), eased into the hills.
  motorsport(r) {
    const k = r / 175;
    const built = apexPlateau(k);
    return { built, grade: (h, x, z) => flatten(h, built(x, z), apexLevel(x, k)) };
  },
  // A terrace on the hillside for the temple compound, a garden basin below it.
  japanese(r) {
    const f = FRONT.japanese;
    const temple = (x: number, z: number) => ellipse(x, z, f * r * 0.2, -r * 0.05, r * 0.24, r * 0.2, 0, 0.9);
    const garden = (x: number, z: number) =>
      ellipse(x, z, f * r * 0.62, r * 0.22, r * 0.18, r * 0.15, 0.3, 1.4); // a gentle basin, not a pit
    return {
      built: (x, z) => Math.max(temple(x, z), garden(x, z)),
      grade: (h, x, z) => flatten(flatten(h, temple(x, z), 24), garden(x, z), 3.2),
    };
  },
  // A shallow lagoon basin for the pavilions over the water.
  wellness(r) {
    const f = FRONT.wellness;
    const lagoon = (x: number, z: number) =>
      ellipse(x, z, f * r * 0.36, r * 0.02, r * 0.3, r * 0.24, 0.2, 0.9);
    return { built: lagoon, grade: (h, x, z) => flatten(h, lagoon(x, z), 0.9) };
  },
  // Two campus terraces stepping up the slope.
  research(r) {
    const f = FRONT.research;
    const lower = (x: number, z: number) => ellipse(x, z, f * r * 0.46, 0, r * 0.2, r * 0.42, 0, 0.6);
    const upper = (x: number, z: number) => ellipse(x, z, f * r * 0.1, r * 0.02, r * 0.2, r * 0.36, 0, 0.7);
    return {
      built: (x, z) => Math.max(lower(x, z), upper(x, z)),
      grade: (h, x, z) => flatten(flatten(h, lower(x, z), 9), upper(x, z), 22),
    };
  },
};

/** A polyline's nearest point to (x, z): distance, the parameter along it (0 … 1), and which side (+1 left of travel). */
function nearestOn(line: [number, number][], x: number, z: number) {
  let best = { d: Infinity, t: 0, side: 1 };
  let run = 0;
  const lens = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]));
  const total = lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const vx = bx - ax;
    const vz = bz - az;
    const u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
    const d = Math.hypot(x - ax - vx * u, z - az - vz * u);
    if (d < best.d)
      best = { d, t: (run + u * lens[i]) / total, side: vx * (z - az) - vz * (x - ax) > 0 ? 1 : -1 };
    run += lens[i];
  }
  return best;
}

/** The central massif's crest: an arc behind the harbour, between the two back districts (island-local). */
const CREST: [number, number][] = [
  [-175, 285],
  [-95, 215],
  [0, 185],
  [95, 225],
  [170, 290],
];
/** Spurs running down from the crest towards the harbour coast, so the districts sit in bays between them. */
const SPURS: [number, number][][] = [
  [
    [-80, 205],
    [-110, 40],
    [-125, -70],
  ],
  [
    [80, 215],
    [115, 50],
    [130, -60],
  ],
];
/** Coves (beaches): direction (radians, island-local), half-width (radians) and depth (m). */
const COVES = [
  { a: -Math.PI / 2, w: 0.32, depth: 90 }, // the harbour
  { a: Math.atan2(-202, 181), w: 0.2, depth: 35 }, // the lagoon beach
  { a: 2.45, w: 0.16, depth: 45 },
  { a: 0.35, w: 0.14, depth: 40 },
];
const angleTo = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/**
 * The island's natural ground (island-local; owner, 2026-10-30: one naturally formed island): a domain-warped coast with
 * coves; beaches only in the coves and where the coast is sheltered, rocky shores rising as cliffs elsewhere; a shelf
 * shoaling to the beaches, deeper off the rocks; rolling hills; a continuous central massif (a crest of varied peaks,
 * long slopes towards the districts, steep down to the back coast) with spurs running down between the districts and
 * gullies cut into its slopes. `beach` is 1 where the shore is sand, 0 where it is rock (texturing, rocks, foam).
 */
function islandNatural(R: number, seed: number) {
  const coast = (x: number, z: number) => {
    const s = R * 0.5;
    const wx = x + R * 0.08 * fbm(x / s + 11, z / s, seed, 3);
    const wz = z + R * 0.08 * fbm(x / s, z / s - 7, seed + 3, 3);
    const a = Math.atan2(wz, wx);
    const lobes =
      0.1 * fbm(Math.cos(a) * 1.8 + 5, Math.sin(a) * 1.8 - 3, seed, 4) + 0.05 * Math.sin(3 * a + 1);
    const coves = COVES.reduce((sum, c) => sum + c.depth * Math.exp(-((angleTo(a, c.a) / c.w) ** 2)), 0);
    return Math.hypot(wx, wz) / (R * (1 + lobes) - coves);
  };
  const beach = (x: number, z: number) => {
    const a = Math.atan2(z, x);
    const cove = Math.max(...COVES.map((c) => Math.exp(-((angleTo(a, c.a) / (c.w * 1.6)) ** 2))));
    const sheltered = smooth(0.15, 0.45, fbm(Math.cos(a) * 2.6 + 9, Math.sin(a) * 2.6 - 4, seed + 61, 3));
    return Math.max(cove, sheltered * 0.8);
  };
  const islets = [0.4, 1.9, 2.6, 3.7, 5.3].map((a, i) => ({
    x: Math.cos(a) * R * (1.12 + 0.05 * i),
    z: Math.sin(a) * R * (1.12 + 0.05 * i),
    r: R * (0.03 + 0.01 * (i % 3)),
  }));
  const height = (x: number, z: number) => {
    const d = coast(x, z);
    const b = beach(x, z);
    // The shore: sand shelving gently, or rock dropping to deeper water and rising as a cliff.
    const reef = 1.6 * fbm(x / 23, z / 23, seed + 41, 3) * smooth(1.05, 1.2, d) * smooth(1.6, 1.3, d);
    const sandy = d > 1.03 ? -18 + 16.5 * smooth(1.6, 1.03, d) + reef : -1.5 + 3.3 * smooth(1.03, 0.95, d);
    const cliffH = 10 + 22 * (0.5 + 0.5 * fbm(x / 60, z / 60, seed + 52, 3));
    const rocky = d > 1.0 ? -24 + 21 * smooth(1.35, 1.0, d) : -3 + (3 + cliffH) * smooth(1.0, 0.955, d);
    let h = rocky + (sandy - rocky) * b;
    const inland = smooth(0.97, 0.72, d);
    // Rolling hills at two scales.
    h +=
      inland *
      (6 + 10 * (0.5 + 0.5 * fbm(x / 150, z / 150, seed + 8, 4)) + 4 * fbm(x / 45, z / 45, seed + 9, 3));
    // The massif: a crest of varied peaks, gentler towards the harbour side than down to the back coast.
    const c = nearestOn(CREST, x, z);
    // Broad ridgelines with a few prominent peaks (owner, 2026-11-02: not a row of sharp triangles): the crest's height
    // varies smoothly along it, with gentler ridged accents; a wider back flank, the spurs as foothills in front.
    const peaks = 120 + 50 * vnoise(c.t * 4, 0.5, seed + 81) + 22 * ridged(c.t * 6, 2.2, seed + 83, 3);
    const w = c.side > 0 ? 85 : 125; // the crest runs left to right seen from the harbour: +side is behind it
    let mountain = peaks * Math.exp(-((c.d / w) ** 2));
    for (const spur of SPURS) {
      const sp = nearestOn(spur, x, z);
      mountain = Math.max(mountain, 55 * (1 - sp.t) ** 1.3 * Math.exp(-((sp.d / 55) ** 2)));
    }
    // Rock texture and gullies: ridged detail on the high ground, deeper channels cut where it is high.
    const crag = 0.8 + 0.14 * ridged(x / 60, z / 60, seed + 7, 4);
    const gully = ridged(x / 70 + fbm(x / 120, z / 120, seed + 3, 2), z / 70, seed + 17, 3) ** 3;
    h += inland * mountain * crag * (1 - 0.22 * gully * smooth(15, 60, mountain));
    for (const p of islets) {
      const q = Math.hypot(x - p.x, z - p.z) / p.r;
      if (q < 1.3)
        h = Math.max(
          h,
          -4 -
            14 * smooth(1, 1.3, q) +
            11 * Math.sqrt(Math.max(0, 1 - q * q)) * (0.75 + 0.5 * vnoise(x / 5, z / 5, seed)),
        );
    }
    return h;
  };
  return { height, beach };
}

/** The roads from the harbour plaza to the districts (island-local polylines; owner: roads connect every district). */
/**
 * The roads and footpaths (island-local polylines; owner, 2026-10-30: roads that follow the land, footpaths, bridges and
 * retaining walls where the ground asks for them). Roads run from the harbour plaza to every district; footpaths lead
 * up the central spur to a viewpoint and along the west coast between the lagoon and the circuit.
 */
/** `steps`: a stone stairway (the temple approach), too steep for a path. */
type Way = { kind: "road" | "path" | "steps"; points: [number, number][] };
const WAYS: Way[] = [
  // West: past the lagoon, round the foot of the spur, to the motorsport district's paddock.
  {
    kind: "road",
    points: [
      [40, -300],
      [110, -250],
      [130, -120],
      [190, -62],
      [300, -60],
      [358, -10],
      [366, 62],
    ],
  },
  // To the lagoon.
  {
    kind: "road",
    points: [
      [130, -120],
      [168, -150],
    ],
  },
  // East: past the campus, climbing to ReConnect's garden; the last climb to the temple gate is on foot.
  {
    kind: "road",
    points: [
      [-40, -300],
      [-110, -250],
      [-150, -150],
      [-172, -36],
    ],
  },
  {
    kind: "steps",
    points: [
      [-172, -36],
      [-178, 0],
      [-190, 40],
      [-196, 70],
      [-199, 90],
    ],
  },
  // To the campus, branching low so it descends gently.
  {
    kind: "road",
    points: [
      [-138, -180],
      [-158, -188],
      [-176, -194],
    ],
  },
  // A footpath from the plaza up the central spur to a viewpoint over the harbour.
  {
    kind: "path",
    points: [
      [0, -282],
      [-22, -205],
      [-38, -120],
      [-52, -35],
      [-49, 42],
    ],
  },
  // The coastal path between the lagoon and the circuit.
  {
    kind: "path",
    points: [
      [292, -168],
      [345, -122],
      [382, -62],
      [392, 8],
    ],
  },
];
const ROAD_HALF = 3.5;
const PATH_HALF = 1.3;
/** Metres above the ground a road may ride on fill before it becomes a bridge; metres of cut before a wall holds it. */
const BRIDGE_ABOVE = 4;
const WALL_CUT = 3;

type Road = {
  kind: Way["kind"];
  half: number;
  path: Sample[];
  /** The way's level along it, and the ground beneath (before the way's own grading). */
  level: Float32Array;
  ground: Float32Array;
  /** Samples carried on a bridge (no grading beneath). */
  bridge: Uint8Array;
};

/**
 * A way's centreline and level: the ground along it, smoothed so it climbs evenly (roads more than paths). Where the
 * level rides more than BRIDGE_ABOVE over the ground for a stretch, that stretch is a bridge.
 */
function roadOf(way: Way, ground: (x: number, z: number) => number): Road {
  const path = samplePath(way.points, false, 1);
  const g = Float32Array.from(path, (s) => ground(s.x, s.z));
  let level = Float32Array.from(g, (v) => Math.max(1.5, v));
  const span = way.kind === "road" ? 10 : way.kind === "path" ? 4 : 2;
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float32Array(level.length);
    for (let i = 0; i < level.length; i++) {
      let sum = 0;
      let n = 0;
      for (let j = Math.max(0, i - span); j <= Math.min(level.length - 1, i + span); j++, n++)
        sum += level[j];
      next[i] = sum / n;
    }
    level = next;
  }
  // The ends meet the ground they join (the plaza, a district's graded ground), ramping in over ~30 m, not stepping.
  const taper = Math.min(20, Math.floor(level.length / 3));
  const g0 = Math.max(1.5, g[0]);
  const g1 = Math.max(1.5, g[g.length - 1]);
  for (let i = 0; i < taper; i++) {
    const k = smooth(0, 1, i / taper);
    level[i] = g0 + (level[i] - g0) * k;
    const j = level.length - 1 - i;
    level[j] = g1 + (level[j] - g1) * k;
  }
  // No steeper than a road (12 %) or a footpath (25 %) allows, going either way; the cuttings and fills this leaves
  // become retaining walls and bridges.
  const step = { road: 0.12, path: 0.25, steps: 0.65 }[way.kind] * 1.5;
  for (let i = 1; i < level.length; i++)
    level[i] = Math.min(level[i - 1] + step, Math.max(level[i - 1] - step, level[i]));
  for (let i = level.length - 2; i >= 0; i--)
    level[i] = Math.min(level[i + 1] + step, Math.max(level[i + 1] - step, level[i]));
  const high = runs(
    Array.from(level, (v, i) => v - g[i] > BRIDGE_ABOVE),
    2,
  );
  // A bridge reaches a little past where the fill would be high, so its abutments sit on the ground.
  const bridge = Uint8Array.from(high, (_, i) =>
    high.slice(Math.max(0, i - 3), i + 4).some(Boolean) ? 1 : 0,
  );
  return {
    kind: way.kind,
    half: way.kind === "road" ? ROAD_HALF : PATH_HALF,
    path,
    level,
    ground: g,
    bridge,
  };
}

/** The whole island's terrain (island-local): natural ground, the four districts' grading, the quay, the roads. */
export function islandTerrain(R: number, seed: number) {
  const { height: natural, beach } = islandNatural(R, seed);
  const grades = island.districts.map((d) => ({ d, ...GRADING[d.theme](d.radius) }));
  // The quay and plaza: built out level to a straight quay edge at z −341 (sharp to seaward, eased inland).
  const quay = (x: number, z: number) =>
    smooth(28, 0, Math.max(Math.abs(x) - 125, 0)) *
    smooth(-344, -341, z) *
    smooth(25, 0, Math.max(z + 262, 0));
  const districtsBuilt = (x: number, z: number) => {
    let b = 0;
    for (const { d, built } of grades) {
      if (Math.hypot(x - d.at[0], z - d.at[1]) > d.radius * 2) continue;
      b = Math.max(b, built(...islandToDistrict(d, x, z)));
    }
    return b;
  };
  const graded = (x: number, z: number) => {
    let n = natural(x, z);
    // The districts sit in lower, gentler ground: within a broad zone round each, the land eases down towards its
    // level, so the grading below meets slopes, not walls (owner: lower developed regions, natural transitions).
    // (Lowland districts only: ReConnect stands up on the hillside on its own terraces.)
    for (const d of island.districts) {
      if (d.rise > 10) continue;
      const k = smooth(d.radius * 1.35, d.radius * 0.8, Math.hypot(x - d.at[0], z - d.at[1]));
      const floor = d.rise + 8;
      if (k > 0 && n > floor) n += (floor - n) * k * 0.85;
    }
    const land = smooth(-0.5, 1.6, n); // grading never raises the sea floor into land
    let h = n;
    for (const { d, grade } of grades) {
      if (Math.hypot(x - d.at[0], z - d.at[1]) > d.radius * 2) continue;
      const [lx, lz] = islandToDistrict(d, x, z);
      h = h + (grade(h - d.rise, lx, lz) + d.rise - h) * land;
    }
    h = flatten(h, quay(x, z), HARBOUR.level);
    // The harbour basin, dredged inside the breakwaters (only where it is already water: no land is cut).
    if (h < 0.5) {
      const basin =
        smooth(20, 0, Math.max(Math.abs(x) - 120, 0)) * smooth(-342, -350, z) * smooth(-505, -485, z);
      h += (Math.min(h, HARBOUR.basinDepth) - h) * basin;
    }
    return h;
  };
  const roads = WAYS.map((w) => roadOf(w, graded));
  // Road samples bucketed in 16 m cells, so each terrain sample checks only the roads near it.
  const cells = new Map<string, [number, number][]>();
  roads.forEach((road, r) =>
    road.path.forEach((s, i) => {
      const key = `${Math.floor(s.x / 16)},${Math.floor(s.z / 16)}`;
      (cells.get(key) ?? cells.set(key, []).get(key)!).push([r, i]);
    }),
  );
  const nearestRoad = (x: number, z: number) => {
    let best = { d: Infinity, level: 0, half: ROAD_HALF, bridge: 0 };
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const [r, k] of cells.get(`${cx + i},${cz + j}`) ?? []) {
          const s = roads[r].path[k];
          const d = Math.hypot(x - s.x, z - s.z);
          if (d < best.d)
            best = { d, level: roads[r].level[k], half: roads[r].half, bridge: roads[r].bridge[k] };
        }
    return best;
  };
  // The ground graded to each way (full under it and its verges, easing out over a few metres), except under bridges.
  const wayMask = (r: ReturnType<typeof nearestRoad>) =>
    r.bridge ? 0 : smooth(r.half + (r.half > 2 ? 9 : 4), r.half + 1.5, r.d);
  const roadMask = (x: number, z: number) => wayMask(nearestRoad(x, z));
  const height = (x: number, z: number) => {
    const h = graded(x, z);
    const r = nearestRoad(x, z);
    return r.d > ROAD_HALF + 9 ? h : flatten(h, wayMask(r), r.level);
  };
  const built = (x: number, z: number) => Math.max(districtsBuilt(x, z), quay(x, z), roadMask(x, z));
  // Paving only as far back as the waterfront's buildings (their backs at z ≈ −282): behind them the graded quay is grass,
  // so the harbour meets the island through a green edge rather than ending in a slab.
  const paved = (x: number, z: number) => Math.max(districtsBuilt(x, z), quay(x, z) * smooth(-262, -284, z));
  return {
    terrain: { radius: R, height, built, paved, forest: () => 0, beach } as Terrain,
    roads,
    grades,
    graded,
  };
}

/**
 * A way's parts: its surface (a road with gravel verges, a footpath of packed earth) at its level; on a bridge, a deck
 * edge, parapets and piers down to the ground; where it cuts more than WALL_CUT into a slope, a stone retaining wall on
 * that side (`ground`: the island before any way was graded).
 */
function wayParts(road: Road, ground: (x: number, z: number) => number, order = 0): Part[] {
  const { path, level, half, bridge } = road;
  const last = path.length - 1;
  const quads = (keep: (i: number) => boolean, vert: (i: number, side: 0 | 1) => number[]) => {
    const pos: number[] = [];
    for (let i = 0; i < last; i++) {
      if (!keep(i) || !keep(i + 1)) continue;
      const q = [vert(i, 0), vert(i, 1), vert(i + 1, 0), vert(i + 1, 1)];
      for (const k of [0, 2, 1, 1, 2, 3]) pos.push(...q[k]);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  };
  const at = (i: number, o: number, y: number) => [path[i].x + path[i].nx * o, y, path[i].z + path[i].nz * o];
  const surface = (a: number, b: number, lift: number, keep: (i: number) => boolean = () => true) =>
    quads(keep, (i, side) => at(i, side ? b : a, level[i] + lift));
  const wall = (
    o: number,
    bottom: (i: number) => number,
    top: (i: number) => number,
    keep: (i: number) => boolean,
  ) => {
    const front = quads(keep, (i, side) => at(i, o, side ? top(i) : bottom(i)));
    const back = quads(keep, (i, side) => at(i, o, side ? bottom(i) : top(i)));
    return mergeGeometries([front, back])!;
  };
  const onGround = (i: number) => !bridge[i];
  const onBridge = (i: number) => !!bridge[i];
  const parts: Part[] = [];
  if (road.kind === "road") {
    parts.push(
      // Each later way a few millimetres lower: where a branch joins, the road it joins is drawn over it (a clean
      // junction, no two surfaces fighting at one depth).
      { geo: surface(-half, half, 0.12 - order * 0.004), mat: "road" },
      { geo: surface(half, half + 1.2, 0.07, onGround), mat: "gravel" },
      { geo: surface(-half - 1.2, -half, 0.07, onGround), mat: "gravel" },
    );
  } else if (road.kind === "path") parts.push({ geo: surface(-half, half, 0.08), mat: "trail" });
  else
    // A stairway: a flat stone tread at each sample, rising one tread at a time.
    for (let i = 0; i < last; i++) {
      const a = path[i];
      const b = path[i + 1];
      parts.push({
        geo: box(half * 2 + 0.6, 0.5, 1.6),
        mat: "stone",
        at: [(a.x + b.x) / 2, Math.max(level[i], level[i + 1]) - 0.15, (a.z + b.z) / 2],
        rot: [0, Math.atan2(b.x - a.x, b.z - a.z), 0],
      });
    }
  if (bridge.some(Boolean)) {
    for (const sx of [-1, 1]) {
      parts.push({
        geo: wall(
          sx * (half + 0.3),
          (i) => level[i] - 1.3,
          (i) => level[i] + 1.0,
          onBridge,
        ),
        mat: "concrete",
      });
    }
    for (let i = 0; i <= last; i += 6)
      if (bridge[i]) {
        const { x, z } = path[i];
        const g = road.ground[i];
        const h = level[i] - 1.3 - g;
        if (h > 0.5)
          parts.push({
            geo: cyl(road.kind === "road" ? 0.9 : 0.35, h + 2, 10),
            mat: "concrete",
            at: [x, g + h / 2 - 1, z],
          });
      }
  }
  // Retaining walls where the way cuts into the slope (the uphill side only).
  for (const sx of [-1, 1] as const) {
    const o = sx * (half + 1.4);
    const cut = (i: number) => {
      const p = path[i];
      return ground(p.x + p.nx * sx * (half + 4), p.z + p.nz * sx * (half + 4)) - level[i];
    };
    const cuts = Array.from(path, (_, i) => onGround(i) && cut(i) > WALL_CUT);
    const keep = runs(cuts, 5);
    if (keep.some(Boolean))
      parts.push({
        geo: wall(
          o,
          (i) => level[i] - 0.5,
          (i) => level[i] + Math.min(7, cut(i)),
          (i) => keep[i],
        ),
        mat: "stone",
      });
  }
  return parts;
}

/** The pirate ship's deck height at ship-local (x, z) at rest (the glide's height map, from the model). */
function deckHeight(x: number, z: number) {
  const i = Math.floor((x - shipDeck.origin[0]) / shipDeck.cell);
  const k = Math.floor((z - shipDeck.origin[1]) / shipDeck.cell);
  if (i < 0 || k < 0 || i >= shipDeck.dims[0] || k >= shipDeck.dims[1]) return 3;
  const h = shipDeck.heights[i + shipDeck.dims[0] * k];
  return h < -50 ? 3 : h;
}

/**
 * The central harbour's fixed layout (island-local metres; owner Task 2), shared by the builder and the tests that check
 * the ship's clearances: the main stone pier (her berth on its east face), two timber jetties, the breakwater arms, the
 * dredged basin and the quay line.
 */
export const HARBOUR = {
  quayZ: -341,
  level: 2.6,
  /** The main pier: x from −6 to 6, from the quay out to z −430. */
  pier: { x0: -6, x1: 6, z0: -430, z1: -341 },
  /** Timber jetties (Poly Haven kit, two sections each), centre line x, from the quay out 38 m. */
  jetties: [-72, 78].map((x) => ({ x0: x - 1.6, x1: x + 1.6, z0: -379.3, z1: -341 })),
  /** Breakwater arms (centre lines; boulder mound half-width ~7 m at the water). */
  arms: [1, -1].map((sx) => [
    [150 * sx, -368],
    [138 * sx, -470],
    [56 * sx, -494],
  ]) as [number, number][][],
  armHalf: 7,
  /** Dredged to this depth inside the breakwaters, so her keel (4.2 m) has a clear 4 m beneath it. */
  basinDepth: -8.5,
  /**
   * The harbour's own boats, moored (Sketchfab, CC BY; ASSETS.md): fishing boats along the west jetty, motor yachts
   * along the east jetty, dinghies at the main pier's west face (away from her berth). `half` and `len`: waterline
   * half-beam and length (m), for the clearance tests; `y`: how deep the model sits for its waterline.
   */
  vessels: [
    { model: "fishing", x: -77.2, z: -354, yaw: 0, height: 9.8, y: -1.4, half: 2.8, len: 14 },
    { model: "fishing", x: -77.2, z: -372, yaw: Math.PI, height: 9.8, y: -1.4, half: 2.8, len: 14 },
    { model: "yacht", x: 82.6, z: -352, yaw: -Math.PI / 2, height: 4.2, y: -0.9, half: 2.2, len: 16 },
    { model: "yacht", x: 82.6, z: -371, yaw: -Math.PI / 2, height: 4.2, y: -0.9, half: 2.2, len: 16 },
    { model: "dinghy", x: -7.8, z: -362, yaw: 0.05, height: 0.92, y: 0.05, half: 1.1, len: 3.6 },
    { model: "dinghy", x: -7.8, z: -406, yaw: Math.PI - 0.08, height: 0.92, y: 0.05, half: 1.1, len: 3.6 },
  ] satisfies {
    model: ModelName;
    x: number;
    z: number;
    yaw: number;
    height: number;
    y: number;
    half: number;
    len: number;
  }[],
};

/** A rope hanging between two points, sagging `sag` metres at its middle (a three-point curve, 4 cm thick). */
const rope = (a: Vector3, b: Vector3, sag: number) =>
  new TubeGeometry(
    new CatmullRomCurve3([
      a,
      a
        .clone()
        .lerp(b, 0.5)
        .setY((a.y + b.y) / 2 - sag),
      b,
    ]),
    16,
    0.045,
    5,
  );

/** A steel quay ladder on a face looking +x: two stiles and rungs every 0.3 m, from below the water to the deck. */
function ladder(x: number, z: number, top: number): Part[] {
  const parts: Part[] = [];
  for (const dz of [-0.25, 0.25])
    parts.push({ geo: cyl(0.03, top + 2, 6), mat: "steel", at: [x, top / 2 - 1, z + dz] });
  for (let y = -1.6; y < top; y += 0.3)
    parts.push({ geo: box(0.04, 0.04, 0.5), mat: "steel", at: [x, y, z] });
  return parts;
}

/** A window: a dark glazed pane set into the wall with a frame and sill, lit warm from within. */
function window(x: number, y: number, z: number, w: number, h: number, yaw: number, out = 0.08): Part[] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  // `out` along the wall's outward normal (+z rotated by yaw).
  const at = (d: number): [number, number, number] => [x + s * d, y, z + c * d];
  return [
    { geo: box(w + 0.24, h + 0.24, 0.12), mat: "white", at: at(out), rot: [0, yaw, 0] },
    { geo: box(w, h, 0.1), mat: "lit", at: at(out + 0.04), rot: [0, yaw, 0] },
    {
      geo: box(w + 0.4, 0.1, 0.3),
      mat: "stone",
      at: [at(out + 0.1)[0], y - h / 2 - 0.1, at(out + 0.1)[2]],
      rot: [0, yaw, 0],
    },
  ];
}

/** A row of windows along a wall facing `yaw` (its outward normal), centred at (x, z), `n` across, `gap` apart. */
const windows = (
  x: number,
  y: number,
  z: number,
  n: number,
  gap: number,
  w: number,
  h: number,
  yaw: number,
  out: number,
) =>
  Array.from({ length: n }, (_, i) => {
    const d = (i - (n - 1) / 2) * gap;
    return window(x + Math.cos(yaw) * d, y, z - Math.sin(yaw) * d, w, h, yaw, out);
  }).flat();

/**
 * The central harbour (island-local; owner Task 2): the one place she docks. A dredged basin behind two rubble
 * breakwaters with light towers at their heads; the main stone pier with her berth on its east face (fenders, bollards,
 * ladders, her mooring lines); two timber jetties with ships alongside; a paved quay with lamps, lifebuoys, cargo, and a
 * waterfront of the harbour master's office and lookout, a maritime warehouse, a glazed welcome centre, a café kiosk and
 * an observation deck over the water.
 */
function harbour(props: Props): Part[] {
  const { level, pier, quayZ } = HARBOUR;
  const at = (x: number, y: number, z: number, yaw = 0, s = 1) =>
    new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromEuler(new Euler(0, yaw, 0)),
      new Vector3(s, s, s),
    );
  const parts: Part[] = [
    // The quay wall and the paved quay and plaza.
    { geo: box(256, 11.4, 1.6), mat: "stone", at: [0, level - 5.7, quayZ - 0.6] },
    // Paved as far back as the waterfront's buildings, edged by a kerb; behind it grass and a row of palms (below).
    { geo: box(232, 0.3, 58), mat: "paving", at: [0, level + 0.12, -310] },
    { geo: box(232, 0.4, 0.6), mat: "stone", at: [0, level + 0.15, -281] },
    { geo: box(250, 0.35, 1.2), mat: "stone", at: [0, level + 0.18, quayZ + 0.1] }, // the quay's coping stones
  ];
  // The main pier: a stone body to the basin floor, paved, a coping, a timber rubbing beam on the berth face.
  const pz = (pier.z0 + pier.z1) / 2;
  const plen = pier.z1 - pier.z0;
  parts.push(
    {
      geo: box(12, level - HARBOUR.basinDepth, plen),
      mat: "stone",
      at: [0, (level + HARBOUR.basinDepth) / 2, pz],
    },
    { geo: box(12.4, 0.28, plen + 0.4), mat: "paving", at: [0, level + 0.14, pz] },
    { geo: box(0.5, 0.35, plen), mat: "stone", at: [5.95, level + 0.32, pz] },
    { geo: box(0.5, 0.35, plen), mat: "stone", at: [-5.95, level + 0.32, pz] },
    { geo: box(0.35, 0.45, plen - 2), mat: "darkwood", at: [6.18, level - 0.5, pz] },
    { geo: box(12.4, 0.35, 0.5), mat: "stone", at: [0, level + 0.32, pier.z0 + 0.1] },
  );
  // Fenders (tyres) along her side, hung from the beam; bollards on the coping; ladders down to the water.
  for (let z = pier.z1 - 8; z > pier.z0 + 3; z -= 6) props.tyre.push(at(6.3, 0.9, z, Math.PI / 2, 1.5));
  const bollards = [-366, -380, -400, -414];
  // Bollards (Sketchfab "BOLLARD MOORING", 0.7 m) on the pier's berth edge and along the quay, coils of rope beside some.
  const bollard = (x: number, z: number, yaw = 0) =>
    props.bollard.push(place("bollard", x, level + 0.28, z, yaw, 0.7));
  const coil = (x: number, z: number, k: number) =>
    props.ropecoil.push(place("ropecoil", x, level + 0.28, z, hash(k, 3, 91) * 6.28, 0.17));
  for (const z of bollards) bollard(4.9, z, Math.PI / 2);
  coil(3.6, -366.8, 1);
  coil(3.7, -413.2, 2);
  for (let x = -112, k = 0; x <= 112; x += 16, k++)
    if (Math.abs(x) > 10) {
      bollard(x, quayZ - 1.4);
      if (k % 3 === 0) coil(x + 1.1, quayZ - 0.4, 10 + k);
    }
  parts.push(...ladder(6.05, -358, level), ...ladder(6.05, -424, level));
  // Her mooring lines: from her rail (her deck's height there, measured from the model) to the pier's bollards: bow and
  // stern lines leading out ahead and astern, two springs crossing.
  const [bx, bz] = island.harbour.berth;
  const rail = (zl: number) => new Vector3(bx - 3.1, deckHeight(-3.1, zl) + 0.4, bz + zl);
  const post = (z: number) => new Vector3(4.9, level + 0.28 + 0.62, z); // the bollard's waist
  for (const [zl, z] of [
    [14, -366],
    [-14, -414],
    [5, -400],
    [-5, -380],
  ] as const)
    parts.push({ geo: rope(rail(zl), post(z), 0.5), mat: "rope" });
  // Lamps along the pier's west edge (clear of her yards) and the quay; lifebuoys on posts.
  for (let z = pier.z1 - 12; z > pier.z0; z -= 16) props.lamp.push(at(-5.2, level + 0.28, z));
  for (let x = -110; x <= 110; x += 22) props.lamp.push(at(x, level + 0.28, quayZ + 5));
  for (const [x, z, yaw] of [
    [-5.4, -372, -Math.PI / 2],
    [-5.4, -410, -Math.PI / 2],
    [-40, quayZ + 1.2, Math.PI],
    [60, quayZ + 1.2, Math.PI],
  ] as const) {
    parts.push({ geo: cyl(0.07, 1.6, 6), mat: "darkwood", at: [x, level + 0.8, z] });
    props.lifebuoy.push(
      at(x + (yaw === Math.PI ? 0 : 0.12), level + 1.35, z + (yaw === Math.PI ? -0.12 : 0), yaw),
    );
  }
  // The jetties (two kit sections each, decks level with the quay) and a ship alongside each.
  for (const j of HARBOUR.jetties) {
    const x = (j.x0 + j.x1) / 2;
    props.pier.push(at(x, level - 2.67, quayZ - 7.1), at(x, level - 2.67, quayZ - 7.1 - 19.1));
    const side = x < 0 ? 1 : -1; // towards the harbour's middle
    props.ship.push(at(x + side * (1.6 + 0.8 + 3.4), -1.6, -362, Math.PI / 2));
  }
  // The harbour's boats, and the dock crane on the quay by the warehouse, its jib out over the water.
  for (const v of HARBOUR.vessels) props[v.model].push(place(v.model, v.x, v.y, v.z, v.yaw, v.height));
  props.crane.push(place("crane", -108, level + 0.28, quayZ + 4.5, Math.PI / 2, 10.2));
  // Cargo on the quay: crates and barrels in stacks, a hand truck.
  // [model, x, z, turn, lift (one crate stacked on two)]
  const cargo: [ModelName, number, number, number, number][] = [
    ["crate", -64, quayZ + 6, 0.3, 0],
    ["crate", -62.8, quayZ + 6.2, 1.2, 0],
    ["crate", -63.4, quayZ + 6.1, 0.76, 0.46],
    ["barrel", -60, quayZ + 5, 0, 0],
    ["barrel", -59.2, quayZ + 5.7, 0.5, 0],
    ["barrel", -59.4, quayZ + 4.3, 1.1, 0],
    ["crate", 30, quayZ + 7, 0.1, 0],
    ["crate", 31.1, quayZ + 7, 0.4, 0],
    ["barrel", 33, quayZ + 6.4, 0.7, 0],
    ["handtruck", 28.6, quayZ + 6.2, 2.4, 0],
  ];
  for (const [m, x, z, yaw, lift] of cargo) props[m].push(at(x, level + 0.28 + lift, z, yaw));
  // The harbour mouth: a red channel buoy to port as she enters (IALA A), light towers on the breakwater heads.
  props.buoy.push(at(34, 0, -528));
  for (const arm of HARBOUR.arms) {
    const [x0] = arm[0];
    for (let i = 0; i < arm.length - 1; i++) {
      const [ax, az] = arm[i];
      const [cx, cz] = arm[i + 1];
      const len = Math.hypot(cx - ax, cz - az);
      const yaw = Math.atan2(cx - ax, cz - az);
      parts.push({
        geo: box(4, 1, len + 4),
        mat: "concrete",
        at: [(ax + cx) / 2, 2.4, (az + cz) / 2],
        rot: [0, yaw, 0],
      });
      const side = Math.sign(x0);
      for (let d = 0; d <= len; d += 3.2)
        for (const s of [-1, 1]) {
          const k = Math.round(d * 7 + s * 3 + side * 11 + i * 101);
          const x = ax + ((cx - ax) * d) / len + Math.cos(yaw) * s * 4.5;
          const z = az + ((cz - az) * d) / len - Math.sin(yaw) * s * 4.5;
          const sc = 3.6 + 1.6 * hash(k, 3, 77);
          props.boulder.push(
            new Matrix4().compose(
              new Vector3(x, -1.4, z),
              new Quaternion().setFromEuler(
                new Euler(hash(k, 4, 77) * 0.5, hash(k, 5, 77) * 6.28, hash(k, 6, 77) * 0.5),
              ),
              new Vector3(sc, sc * 1.4, sc),
            ),
          );
        }
    }
    // A light tower on the head: a white tapered shaft, a gallery, a glazed lantern, a coloured cap (red to port).
    const [hx, hz] = arm[arm.length - 1];
    const cap = hx > 0 ? "red" : "copper";
    parts.push(
      { geo: new CylinderGeometry(1.5, 2.1, 1.2, 20), mat: "concrete", at: [hx, 3.3, hz] },
      { geo: new CylinderGeometry(1.1, 1.5, 7, 20), mat: "white", at: [hx, 7.4, hz] },
      { geo: new CylinderGeometry(1.7, 1.7, 0.25, 20), mat: "steel", at: [hx, 11, hz] },
      { geo: new CylinderGeometry(0.9, 0.9, 1.4, 16), mat: "lit", at: [hx, 11.8, hz] },
      { geo: new ConeGeometry(1.05, 1.2, 16), mat: cap, at: [hx, 13.1, hz] },
    );
  }
  // The waterfront. The harbour master's office: stone ground floor, rendered upper floor, a lookout tower with a
  // gallery, hipped tiled roofs, a front door and lit windows facing the harbour (−z).
  const front = Math.PI; // walls facing the harbour look −z
  {
    const [x, z] = [0, -292];
    const y = level + 0.28;
    parts.push(
      { geo: box(18, 4.2, 12), mat: "stone", at: [x, y + 2.1, z] },
      { geo: box(18, 3.6, 12), mat: "white", at: [x, y + 6, z] },
      { geo: hip(21, 15, 3.2, 0.3), mat: "tiles", at: [x, y + 9.4, z] },
      { geo: box(6, 8, 6), mat: "white", at: [x + 5, y + 12, z + 1] },
      { geo: box(7.6, 0.3, 7.6), mat: "darkwood", at: [x + 5, y + 16.1, z + 1] }, // the lookout's gallery
      { geo: box(6.2, 2.2, 6.2), mat: "lit", at: [x + 5, y + 17.3, z + 1] },
      { geo: hip(8, 8, 2.4, 0.15), mat: "tiles", at: [x + 5, y + 19.6, z + 1] },
      { geo: box(2.2, 3, 0.3), mat: "darkwood", at: [x - 3, y + 1.5, z - 6.05] }, // the door
      { geo: box(3.2, 0.25, 1.6), mat: "darkwood", at: [x - 3, y + 3.3, z - 6.6] }, // its canopy
      { geo: cyl(0.06, 9, 6), mat: "steel", at: [x - 8, y + 4.5, z - 7] }, // flagpole
      ...windows(x + 3, y + 2.2, z - 6, 3, 3.2, 1.3, 1.8, front, 0),
      ...windows(x, y + 6.1, z - 6, 5, 3.2, 1.3, 1.7, front, 0),
    );
  }
  // The waterfront shares one harbour-town palette (owner, Task 2: a cohesive settlement): whitewashed walls over a
  // stone base, slate roofs, dark timber doors and trim; the café's red awning is the one accent.
  // The maritime warehouse: a long stone-based shed with a gabled roof, cargo doors and a row of high windows.
  {
    const [x, z] = [-88, -292];
    const y = level + 0.28;
    parts.push(
      { geo: box(34, 1.6, 15), mat: "stone", at: [x, y + 0.8, z] },
      { geo: box(34, 6.4, 15), mat: "white", at: [x, y + 4.8, z] },
      {
        geo: new CylinderGeometry(9.6, 9.6, 35, 3).rotateZ(Math.PI / 2).scale(1, 0.42, 1),
        mat: "tiles",
        at: [x, y + 9.7, z],
      },
      ...[-10, 0, 10].map((dx): Part => ({
        geo: box(4.2, 4.6, 0.3),
        mat: "darkwood",
        at: [x + dx, y + 2.9, z - 7.55],
      })),
      ...windows(x, y + 6.6, z - 7.5, 6, 5.4, 1.4, 1, front, 0),
    );
  }
  // The welcome centre: a glazed hall between whitewashed gable walls, under a slate roof (warm and open).
  {
    const [x, z] = [86, -292];
    const y = level + 0.28;
    parts.push(
      { geo: box(26, 0.4, 15), mat: "stone", at: [x, y + 0.2, z] },
      { geo: box(24, 4.4, 12), mat: "lit", at: [x, y + 2.6, z] },
      { geo: box(1.2, 4.8, 13), mat: "white", at: [x - 12.6, y + 2.8, z] },
      { geo: box(1.2, 4.8, 13), mat: "white", at: [x + 12.6, y + 2.8, z] },
      { geo: hip(28, 16, 2.6, 0.35), mat: "tiles", at: [x, y + 5.2, z] },
      ...[-12, -6, 0, 6, 12].flatMap((dx): Part[] =>
        [-1, 1].map((sz): Part => ({
          geo: box(0.3, 4.6, 0.3),
          mat: "darkwood",
          at: [x + dx, y + 2.7, z + sz * 6.15],
        })),
      ),
    );
  }
  // The café kiosk on the quay: whitewashed, with a red awning over a small terrace of tables.
  {
    const [x, z] = [-48, quayZ + 9];
    const y = level + 0.28;
    parts.push(
      { geo: box(7, 3.2, 5), mat: "white", at: [x, y + 1.6, z + 2] },
      { geo: hip(8.6, 6.6, 1.4, 0.4), mat: "tiles", at: [x, y + 3.9, z + 2] },
      { geo: box(5, 1.2, 0.1), mat: "lit", at: [x, y + 1.9, z - 0.55] },
      { geo: box(7.4, 0.12, 3.4), mat: "red", at: [x, y + 2.9, z - 1.9], rot: [0.32, 0, 0] }, // the awning
    );
    for (const [dx, dz] of [
      [-2.4, -4.2],
      [0.6, -5],
      [3, -3.8],
    ] as const)
      parts.push(
        { geo: cyl(0.45, 0.06, 12), mat: "timber", at: [x + dx, y + 0.75, z + dz] },
        { geo: cyl(0.05, 0.72, 6), mat: "iron", at: [x + dx, y + 0.36, z + dz] },
      );
  }
  // The observation deck: timber, cantilevered over the water at the quay's east end, railed.
  {
    const [x, z] = [116, quayZ - 6];
    const y = level + 0.3;
    parts.push({ geo: box(14, 0.4, 12), mat: "timber", at: [x, y, z] });
    for (const dx of [-6, 6])
      parts.push({ geo: cyl(0.3, 12, 8), mat: "darkwood", at: [x + dx, y - 6, z - 5] });
    parts.push(
      { geo: box(14, 0.08, 0.1), mat: "darkwood", at: [x, y + 1.1, z - 6] },
      { geo: box(0.1, 0.08, 12), mat: "darkwood", at: [x - 7, y + 1.1, z] },
      { geo: box(0.1, 0.08, 12), mat: "darkwood", at: [x + 7, y + 1.1, z] },
    );
    for (let dx = -7; dx <= 7; dx += 1.75)
      parts.push({ geo: box(0.08, 1.1, 0.08), mat: "darkwood", at: [x + dx, y + 0.55, z - 6] });
  }
  return parts;
}

/**
 * Island-wide planting by geography (island-local), each kind in loose clusters with its own scale, turn and a slight
 * lean: palms on warm low ground near the beaches; shrubs along forest edges and road verges; ferns in the shade at the
 * forest margins; low ground cover scattered over open grassy slopes. Nothing on built ground, rock or sand.
 */
function plantWild(t: Terrain, seed: number, props: Props) {
  const R = t.radius;
  const slopeAt = (x: number, z: number) =>
    Math.hypot(t.height(x + 2, z) - t.height(x - 2, z), t.height(x, z + 2) - t.height(x, z - 2)) / 4;
  const plant = (
    model: ModelName,
    count: number,
    s0: number,
    accept: (x: number, z: number, y: number, slope: number, forest: number) => boolean,
    [lo, hi]: [number, number],
    spread = 14,
  ) => {
    const out = props[model];
    for (let k = 0, n = 0; n < count && k < count * 60; k++) {
      const g = Math.floor(k / 5); // clusters of up to five
      const x = (hash(g, 1, s0) * 2 - 1) * R * 1.05 + (hash(k, 7, s0) - 0.5) * spread;
      const z = (hash(g, 2, s0) * 2 - 1) * R * 1.05 + (hash(k, 8, s0) - 0.5) * spread;
      const y = t.height(x, z);
      const forest = t.forest(x, z);
      if (y < 2 || t.built(x, z) > 0.05 || !accept(x, z, y, slopeAt(x, z), forest)) continue;
      const sc = lo + (hi - lo) * hash(k, 3, s0);
      out.push(
        new Matrix4().compose(
          new Vector3(x, y - 0.1, z),
          new Quaternion().setFromEuler(
            new Euler(
              (hash(k, 5, s0) - 0.5) * 0.12,
              hash(k, 4, s0) * Math.PI * 2,
              (hash(k, 6, s0) - 0.5) * 0.12,
            ),
          ),
          new Vector3(sc, sc * (0.85 + 0.3 * hash(k, 9, s0)), sc),
        ),
      );
      n++;
    }
  };
  const beach = t.beach ?? (() => 1);
  // Palms: warm, low, gentle ground near a beach.
  plant("palm", 80, seed + 401, (x, z, y, sl) => y < 14 && sl < 0.35 && beach(x, z) > 0.35, [1.8, 2.8], 22);
  // Shrubs: forest edges and verges.
  plant("shrub", 520, seed + 402, (x, z, y, sl, f) => f > 0.03 && f < 0.5 && sl < 0.7, [1.1, 2.2]);
  // Ferns: the shaded forest margins, on the higher, damper ground.
  plant(
    "fern",
    320,
    seed + 403,
    (x, z, y, sl, f) => f > 0.15 && f < 0.6 && y > 12 && sl < 0.8,
    [1.6, 2.8],
    10,
  );
  // Low ground cover: open grassy slopes.
  plant(
    "cover",
    600,
    seed + 404,
    (x, z, y, sl, f) => f < 0.02 && sl > 0.05 && sl < 0.55 && y > 4,
    [4, 8],
    18,
  );
}

/** A district's view of the island terrain, in its own frame and design levels (for its architecture and flora). */
function districtView(t: Terrain, d: District): Terrain {
  const at = (x: number, z: number) => districtToIsland(d, x, z);
  return {
    radius: d.radius,
    height: (x, z) => t.height(...at(x, z)) - d.rise,
    built: (x, z) => t.built(...at(x, z)),
    forest: (x, z) => t.forest(...at(x, z)),
  };
}

/** Model trees from scattered places: the model at each, at a real height. */
function plantModels(placed: Trees, model: "palm" | "sakura", seed: number, out: Matrix4[]) {
  const [lo, hi] = model === "palm" ? [11, 18] : [8, 12];
  const pos = new Vector3();
  const rot = new Quaternion();
  const scale = new Vector3();
  placed.matrices.forEach((m, k) => {
    m.decompose(pos, rot, scale);
    out.push(
      place(model, pos.x, pos.y, pos.z, hash(k, 42, seed) * Math.PI * 2, lo + (hi - lo) * hash(k, 41, seed)),
    );
  });
}

/** The forest's height (m) over the island: low dry scrub round the motorsport district, full forest elsewhere. */
function canopyAt(x: number, z: number) {
  const apex = island.districts.find((d) => d.theme === "motorsport")!;
  return 15 - 11 * smooth(apex.radius * 1.5, apex.radius * 0.9, Math.hypot(x - apex.at[0], z - apex.at[1]));
}

/** The forest's species (Poly Haven, CC0; ASSETS.md), each drawn as impostors (assets-src/scripts/bake-impostor.py). */
export const FOREST_SPECIES = [
  "island_tree_01",
  "island_tree_02",
  "island_tree_03",
  "tree_small_02",
  "fir_tree_01_a",
  "fir_tree_01_b",
  "fir_tree_01_c",
] as const;
export type ForestSpecies = (typeof FOREST_SPECIES)[number];

/** Each species: its model's height in its own units, and the height (m) it grows to on the island, low to high. */
/**
 * Each species: its model's height in its own units, the height (m) it grows to on the island, low to high, and its
 * crown's radius as a share of its height (from the models' proportions; for its shadow on the ground).
 */
const FOREST: Record<ForestSpecies, { model: number; grows: [number, number]; crown: number }> = {
  island_tree_01: { model: 5.0, grows: [10, 15], crown: 0.45 }, // tall, round-crowned broadleaf
  island_tree_02: { model: 3.39, grows: [8, 12], crown: 0.6 }, // spreading, windswept
  island_tree_03: { model: 2.6, grows: [6, 9], crown: 0.55 }, // low and many-stemmed
  tree_small_02: { model: 4.53, grows: [6, 10], crown: 0.32 }, // slender young growth
  // The conifers of the upper slopes: Fir Tree 01's three trees, each baked on its own.
  fir_tree_01_a: { model: 18.93, grows: [14, 20], crown: 0.17 },
  fir_tree_01_b: { model: 14.06, grows: [11, 16], crown: 0.2 },
  fir_tree_01_c: { model: 14.52, grows: [11, 16], crown: 0.2 },
};
const FIRS = ["fir_tree_01_a", "fir_tree_01_b", "fir_tree_01_c"] as const;

/** One tree of the forest: where it stands, its height (m) and its crown's radius (m), for its shadow. */
type Tree = {
  species: ForestSpecies | ModelTree;
  x: number;
  y: number;
  z: number;
  h: number;
  crown: number;
  turn: number;
};

/**
 * Trees drawn as models near the camera (impostors of the same model beyond: `Placed`), planted where the camera comes
 * close (owner, 2026-11-02: recognisable tree geometry in close and medium views): round the districts and the harbour.
 * Sketchfab CC BY "Realistic Tree 2 Free" (Next Spring) and "Pine Tree" (evolveduk).
 */
type ModelTree = "broadleaf" | "pine";
const MODEL_TREES: Record<ModelTree, { grows: [number, number]; crown: number }> = {
  broadleaf: { grows: [10, 15], crown: 0.36 },
  pine: { grows: [11, 17], crown: 0.2 },
};

/**
 * The forest (owner, 2026-11-01: real trees of several species in zones, natural clusters, clearings and visible
 * forest floor, not a carpet of identical crowns; "do not simply increase the number of trees"). One candidate per cell
 * of a jittered 7.5 m grid, kept with the forest's density there, the stand's own density (large-scale noise: dense
 * woods to open, park-like ground) and glades (a second noise); never on built ground (only into its soft margins).
 * Zones by ground: windswept low trees on the coast; broadleaf stands inland, each held by one species, slender young
 * trees at their edges; firs mixing in up the mountain (from ~70 m, all of it above 130 m), thinning to the treeline;
 * firs among the broadleaf round the hillside temple (ReConnect); low, open scrub round the circuit (APEX).
 * Heights vary by species, a third either way, and one tree in twenty-five stands out above the rest.
 */
function plantForest(t: Terrain, seed: number): Tree[] {
  const out: Tree[] = [];
  const step = 7.5;
  const n = Math.ceil((t.radius * 1.1) / step);
  const near = (theme: IslandTheme, x: number, z: number, k: number) => {
    const d = island.districts.find((q) => q.theme === theme)!;
    return smooth(d.radius * k, d.radius * 0.6, Math.hypot(x - d.at[0], z - d.at[1]));
  };
  for (let j = -n; j <= n; j++)
    for (let i = -n; i <= n; i++) {
      const x = (i + (hash(i, j, seed + 501) - 0.5) * 0.9) * step;
      const z = (j + (hash(i, j, seed + 502) - 0.5) * 0.9) * step;
      const f = t.forest(x, z);
      const y = t.height(x, z);
      // Into the soft margins of built ground (a district's grounds, road verges), where the forest thins out; never
      // down at the waterline (the forest's grid is interpolated just above the beach).
      if (f < 0.05 || y < 3 || t.built(x, z) > 0.3) continue;
      const stand = 0.35 + 0.65 * smooth(-0.45, 0.35, fbm(x / 130, z / 130, seed + 510, 3));
      const glades = smooth(-0.5, -0.15, fbm(x / 55, z / 55, seed + 503, 3));
      const coast = smooth(16, 6, y);
      const apex = near("motorsport", x, z, 1.6);
      const density = Math.sqrt(f) * stand * glades * (1 - 0.45 * coast) * (1 - 0.6 * apex);
      if (hash(i, j, seed + 504) > density) continue;
      const alpine = Math.max(smooth(70, 130, y), 0.4 * near("japanese", x, z, 1.5));
      const edge = smooth(0.5, 0.12, f) * 0.55;
      const kind = fbm(x / 80, z / 80, seed + 507, 2);
      const r = hash(i, j, seed + 508);
      const species: ForestSpecies =
        r < alpine
          ? FIRS[Math.floor(hash(i, j, seed + 509) * 3)]
          : r < alpine + (1 - alpine) * Math.max(edge, coast * 0.8, apex * 0.9)
            ? coast > 0.5 || apex > 0.5
              ? "island_tree_03"
              : "tree_small_02"
            : kind < -0.18
              ? "island_tree_03"
              : kind < 0.2
                ? "island_tree_01"
                : "island_tree_02";
      // Trees with geometry where close views look (the forest's edges facing the districts, their roads and the
      // harbour), most of them; the forest behind keeps its species.
      const close =
        (island.districts.some((d) => Math.hypot(x - d.at[0], z - d.at[1]) < d.radius * 1.3) ||
          Math.hypot(x - island.harbour.plaza[0], z - island.harbour.plaza[1]) < 200) &&
        (f < 0.6 || t.built(x, z) > 0.02) &&
        hash(i, j, seed + 513) < 0.7;
      const grown: ForestSpecies | ModelTree = close
        ? species.startsWith("fir")
          ? "pine"
          : "broadleaf"
        : species;
      const { grows, crown } = grown === "broadleaf" || grown === "pine" ? MODEL_TREES[grown] : FOREST[grown];
      const emergent = hash(i, j, seed + 511) < 0.04 ? 1.3 : 1;
      const h =
        (grows[0] + (grows[1] - grows[0]) * hash(i, j, seed + 505)) *
        (0.85 + 0.3 * hash(i, j, seed + 512)) *
        emergent *
        (canopyAt(x, z) / 15);
      out.push({ species: grown, x, y, z, h, crown: crown * h, turn: hash(i, j, seed + 506) * Math.PI * 2 });
    }
  return out;
}

/** The forest as instance matrices by species (impostors, scene/ports/impostor.ts): place, turn, scale. */
function forestMatrices(trees: Tree[]) {
  const out = Object.fromEntries(FOREST_SPECIES.map((k) => [k, [] as Matrix4[]])) as Record<
    ForestSpecies,
    Matrix4[]
  >;
  for (const tr of trees) {
    if (tr.species === "broadleaf" || tr.species === "pine") continue; // models (props), not impostor species
    const s = tr.h / FOREST[tr.species].model;
    out[tr.species].push(
      new Matrix4().compose(
        new Vector3(tr.x, tr.y - 0.3, tr.z),
        new Quaternion().setFromEuler(new Euler(0, tr.turn, 0)),
        new Vector3(s, s, s),
      ),
    );
  }
  return out;
}

/** Texels per side of the trees' shade on the ground, over the terrain mesh's square (`TERRAIN_SPAN` × radius). */
const SHADE_SIZE = 2048;
export const TERRAIN_SPAN = 2.9;

/**
 * The trees' shade on the ground (owner, 2026-11-01: a forest with its floor and shadows, not a carpet): every crown's
 * shadow cast along the scene's sun (environment/sky.ts SUN, turned into the island's frame), its centre carried off
 * from the tree by the crown's height over the sun's elevation and stretched along the sun's way, plus a little shade
 * at each trunk; rasterised once (island-local, 0.6 m a texel) for the terrain shader to read: a forest whose floor
 * shows between the trees in light and shade, on any slope.
 */
function treeShade(t: Terrain, trees: { x: number; z: number; h: number; crown: number }[]) {
  const span = t.radius * TERRAIN_SPAN;
  const px = span / SHADE_SIZE;
  const data = new Uint8Array(SHADE_SIZE * SHADE_SIZE);
  const [ox, oz] = worldToIsland(0, 0);
  const [sx, sz] = worldToIsland(SUN.x, SUN.z);
  const len = Math.hypot(sx - ox, sz - oz);
  const [dx, dz] = [(sx - ox) / len, (sz - oz) / len]; // towards the sun, island-local
  const elevation = Math.asin(SUN.y / SUN.length());
  const reach = 1 / Math.tan(elevation);
  const stretch = 1 / Math.sin(elevation);
  const splat = (cx: number, cz: number, along: number, across: number, strength: number) => {
    const ext = Math.max(along, across) + px;
    const i0 = Math.max(0, Math.floor((cx - ext + span / 2) / px));
    const i1 = Math.min(SHADE_SIZE - 1, Math.ceil((cx + ext + span / 2) / px));
    const j0 = Math.max(0, Math.floor((cz - ext + span / 2) / px));
    const j1 = Math.min(SHADE_SIZE - 1, Math.ceil((cz + ext + span / 2) / px));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const ux = (i + 0.5) * px - span / 2 - cx;
        const uz = (j + 0.5) * px - span / 2 - cz;
        const d = Math.hypot((ux * dx + uz * dz) / along, (-ux * dz + uz * dx) / across);
        if (d >= 1) continue;
        const v = Math.round(strength * (1 - smooth(0.55, 1, d)));
        const k = j * SHADE_SIZE + i;
        if (v > data[k]) data[k] = v;
      }
  };
  for (const tr of trees) {
    const lift = tr.h * 0.62 * reach; // the crown's middle, carried off along the ground away from the sun
    splat(tr.x - dx * lift, tr.z - dz * lift, tr.crown * stretch, tr.crown, 210);
    splat(tr.x, tr.z, tr.crown * 0.35, tr.crown * 0.35, 150); // the shade at its foot
  }
  return { data, size: SHADE_SIZE, span };
}

/** The palms and cherry trees placed as models, as shade casters: where each stands, its height and crown. */
function modelTrees(props: Props) {
  const p = new Vector3();
  const q = new Quaternion();
  const sc = new Vector3();
  return (["palm", "sakura", "broadleaf", "pine"] as const).flatMap((m) =>
    props[m].map((mat) => {
      mat.decompose(p, q, sc);
      const h = sc.y * MODEL_HEIGHT[m];
      const share = {
        palm: 0.3,
        sakura: 0.45,
        broadleaf: MODEL_TREES.broadleaf.crown,
        pine: MODEL_TREES.pine.crown,
      }[m];
      return { x: p.x, z: p.z, h, crown: h * share };
    }),
  );
}

/**
 * The project island (content/island.ts; owner, 2026-10-30): one terrain (two levels of detail) with its four districts,
 * their architecture and flora, the harbour, the roads and rocks, all in island-local metres.
 */
export function buildProjectIsland() {
  const R = island.radius;
  const seed = 5;
  const made = islandTerrain(R, seed);
  const raw = cached(made.terrain, 4, (grid, n, half, step) =>
    erode(grid, n, half, step, seed, (x, z, h) =>
      // Natural ground only: never the districts, the quay, the roads, the harbour basin or the beaches.
      h < 6 ? 0 : (1 - smooth(0, 0.05, made.terrain.built(x, z))) * smooth(6, 14, h),
    ),
  );
  const forestGrid = cached({ ...raw, height: forestOf(raw.height, raw.built, seed) }, 4).height;
  const t: Terrain = { ...raw, forest: forestGrid };
  const props = Object.fromEntries(MODEL_NAMES.map((m) => [m, [] as Matrix4[]])) as unknown as Props;
  const trees: Trees[] = [];
  const parts: Part[] = [];
  island.districts.forEach((d, di) => {
    const view = districtView(t, d);
    const frame = new Matrix4().compose(
      new Vector3(d.at[0], d.rise, d.at[1]),
      new Quaternion().setFromEuler(new Euler(0, d.turn, 0)),
      new Vector3(1, 1, 1),
    );
    const local = Object.fromEntries(MODEL_NAMES.map((m) => [m, [] as Matrix4[]])) as unknown as Props;
    for (const p of ARCHITECTURE[d.theme](view, local)) parts.push({ ...p, frame });
    FLORA[d.theme].forEach((f, i) => {
      const s = SEEDS[d.theme] + 100 * (i + 1) + di;
      const scattered = scatter(view, s, f.count, f.species, f.tones, f.inBuilt);
      const placed = f.within
        ? {
            ...scattered,
            matrices: scattered.matrices.filter(
              (m) => Math.hypot(m.elements[12], m.elements[14]) < d.radius * f.within!,
            ),
          }
        : scattered;
      if (f.model) plantModels(placed, f.model, s, local[f.model]);
      else trees.push({ ...placed, matrices: placed.matrices.map((m) => frame.clone().multiply(m)) });
    });
    for (const m of MODEL_NAMES) for (const p of local[m]) props[m].push(frame.clone().multiply(p));
  });
  plantWild(t, seed, props);
  parts.push(...harbour(props));
  // Palms along the grass behind the harbour's paving (a seafront promenade), clear of the roads leaving it.
  for (let x = -105; x <= 105; x += 15) {
    if (WAYS.some((w) => nearestOn(w.points, x, -276).d < 14)) continue;
    props.palm.push(
      place(
        "palm",
        x,
        t.height(x, -276) - 0.1,
        -276,
        hash(x, 3, seed) * Math.PI * 2,
        11 + 3 * hash(x, 4, seed),
      ),
    );
  }
  made.roads.forEach((road, k) => parts.push(...wayParts(road, made.graded, k)));
  // The viewpoint at the top of the spur footpath: a timber deck with a rail, looking out over the harbour.
  const [vx, vz] = [-49, 42];
  const vy = t.height(vx, vz);
  parts.push({ geo: box(9, 0.5, 7), mat: "timber", at: [vx, vy + 0.5, vz] });
  for (const [dx, dz, w, d] of [
    [0, -3.4, 9, 0.15],
    [-4.4, 0, 0.15, 7],
    [4.4, 0, 0.15, 7],
  ] as const)
    parts.push({ geo: box(w, 1.1, d), mat: "darkwood", at: [vx + dx, vy + 1.3, vz + dz] });
  rocks(t, seed, props, 260);
  const wood = plantForest(t, seed);
  for (const tr of wood)
    if (tr.species === "broadleaf" || tr.species === "pine")
      props[tr.species].push(place(tr.species, tr.x, tr.y - 0.3, tr.z, tr.turn, tr.h));
  return {
    /** The forest's trees by species (impostors, scene/ports/impostor.ts): place, turn and scale from the model. */
    forest: forestMatrices(wood),
    /** The trees' shade on the ground (palms and cherries too), for the terrain shader. */
    shade: treeShade(t, [
      ...wood.filter((tr) => tr.species !== "broadleaf" && tr.species !== "pine"),
      ...modelTrees(props),
    ]),
    terrain: t,
    /** The top of whatever stands on the ground there: the canopy where there is forest (for the orbit camera). */
    surface: (x: number, z: number) => t.height(x, z) + t.forest(x, z) * canopyAt(x, z),
    near: terrainMesh(t, seed, 320),
    far: terrainMesh(t, seed, 96),
    trees,
    buildings: assemble(parts),
    props,
  };
}
