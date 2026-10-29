"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  LineBasicMaterial,
  CustomBlending,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  MathUtils,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  type Camera,
  type Group,
  type Matrix4,
  type LineSegments,
  type Mesh,
} from "three";
import { MAST_CAMERA } from "@/experience/sequences/cameras";
import { useExp } from "@/experience/store";
import { screenFov } from "../CameraRig";
import { bleed, visible } from "../bleed";
import { DRAFT } from "../ship/buoyancy";
import {
  CONSTELLATION,
  constellation,
  coreReveal,
  iconCount,
  iconPixels,
  iconReveal,
  isTall,
  layoutFor,
  linkReveal,
  parentsOf,
  pathToCore,
  STACK_ID,
} from "./icons";
import { LOGOS } from "./logos";

// The tech constellation (docs/PLAN.md Phase 3): one instanced draw call of camera-facing nodes in ship-model space
// (mounted in the hull group, so they ride the swell with the camera and stay put in frame): the technology icons plus
// the MY STACK node (the instance after them, no logo, a brass ring) inside a faint wire globe. Logos are drawn once into
// a small atlas: glyph in red, a soft glow in green; the disc and ring are drawn in the shader. Positions are computed
// on the CPU each frame (nine nodes), which also gives the DOM (ui/TechConstellation: buttons and links) their place.

const CELL = 256;
const COLS = 4;
const ROWS = 2;
const CYAN = new Color("#8BE0EC");
const WHITE = new Color("#F5FAFF");
const DEEP = new Color("#0B3048");
const BRASS = new Color("#D8BC87");

function makeAtlas() {
  const draw = (blur: number) => {
    const c = document.createElement("canvas");
    c.width = CELL * COLS;
    c.height = CELL * ROWS;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.filter = blur ? `blur(${blur}px)` : "none";
    CONSTELLATION.forEach((t, i) => {
      g.save();
      const glyph = CELL * 0.44; // the logo's 24-unit box, inside the disc
      g.translate((i % COLS) * CELL + (CELL - glyph) / 2, Math.floor(i / COLS) * CELL + (CELL - glyph) / 2);
      g.scale(glyph / 24, glyph / 24);
      g.fill(new Path2D(LOGOS[t.id]!));
      g.restore();
    });
    return g.getImageData(0, 0, c.width, c.height).data;
  };
  const glyph = draw(0);
  const glow = draw(10);
  const out = document.createElement("canvas");
  out.width = CELL * COLS;
  out.height = CELL * ROWS;
  const ctx = out.getContext("2d")!;
  const img = ctx.createImageData(out.width, out.height);
  for (let p = 0; p < img.data.length; p += 4) {
    img.data[p] = glyph[p + 3];
    img.data[p + 1] = glow[p + 3];
    img.data[p + 3] = 255; // opaque, so the browser never premultiplies the channels away
  }
  ctx.putImageData(img, 0, 0);
  const tex = new CanvasTexture(out);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const vertexShader = /* glsl */ `
  attribute vec3 aCenter;
  attribute float aCell;
  attribute vec4 aState; // reveal, hover, selected, dimmed (another node is selected)
  attribute float aSize; // metres (render loop: a set on-screen size per icon)
  varying vec2 vUv;
  varying vec2 vAtlas;
  varying vec4 vState;
  varying float vCell;
  void main() {
    vec4 mv = modelViewMatrix * vec4(aCenter, 1.0);
    float s = aSize * (0.7 + 0.3 * aState.x) * (1.0 + 0.1 * aState.y + 0.18 * aState.z);
    mv.xy += position.xy * s;
    gl_Position = projectionMatrix * mv;
    vUv = uv;
    vec2 cell = vec2(mod(aCell, ${COLS}.0), floor(aCell / ${COLS}.0));
    vAtlas = vec2((cell.x + uv.x) / ${COLS}.0, 1.0 - (cell.y + 1.0 - uv.y) / ${ROWS}.0);
    vState = aState;
    vCell = aCell;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec3 uCyan;
  uniform vec3 uWhite;
  uniform vec3 uDeep;
  uniform vec3 uBrass;
  uniform float uDisc; // the logo disc's opacity: fuller on phones, where the nodes sit over the cream sail
  varying vec2 vUv;
  varying vec2 vAtlas;
  varying vec4 vState;
  varying float vCell;
  // Premultiplied "over".
  void over(inout vec4 dst, vec3 c, float a) { dst = vec4(c * a, a) + dst * (1.0 - a); }
  void main() {
    float r = length(vUv - 0.5);
    float aa = fwidth(r);
    float hi = max(vState.y, vState.z);
    vec4 col = vec4(0.0);
    if (vCell < 0.0) {
      // MY STACK: a deeper disc, a brass outer ring and a cyan inner one (its name is DOM text over it).
      over(col, uDeep, 0.6 * smoothstep(0.42 + aa, 0.42 - aa, r));
      over(col, uBrass, (0.75 + 0.25 * hi) * smoothstep(0.014 + aa, 0.014 - aa, abs(r - 0.42)));
      over(col, uCyan, (0.4 + 0.45 * hi) * smoothstep(0.008 + aa, 0.008 - aa, abs(r - 0.36)));
      gl_FragColor = col * vState.x;
      return;
    }
    vec2 t = texture2D(uAtlas, vAtlas).rg;
    over(col, uDeep, uDisc * smoothstep(0.42 + aa, 0.42 - aa, r)); // a Deep Ocean disc: legible over cloud and canvas
    over(col, uCyan, (0.35 + 0.35 * vState.z) * smoothstep(0.012 + aa, 0.012 - aa, abs(r - 0.42))); // brass-thin ring
    over(col, uCyan, t.g * (0.35 + 0.45 * hi)); // restrained glow (no bloom pass)
    over(col, mix(uCyan, uWhite, 0.2 + 0.55 * hi), t.r);
    gl_FragColor = col * vState.x * (1.0 - 0.55 * vState.w); // unrelated nodes recede, never vanish
  }
`;

const point = new Vector3();
const projected = new Vector3();
const toModel = new Vector3(0, DRAFT, 0);

/** Ship-model point → visible-screen px (y down), written into `out`; `canvas` is the whole canvas (bleed.ts). */
function toScreen(
  p: Vector3,
  model: Matrix4 | undefined,
  camera: Camera,
  canvas: { width: number; height: number },
  out: { x: number; y: number },
) {
  projected.copy(p);
  if (model) projected.applyMatrix4(model);
  projected.project(camera);
  out.x = (projected.x * 0.5 + 0.5) * canvas.width;
  out.y = (-projected.y * 0.5 + 0.5) * canvas.height - bleed.top;
}

/** Each node's resting place in ship-model metres (MY STACK last), framed from the mast camera on this screen's aspect. */
function slotsFor(aspect: number) {
  const cam = new PerspectiveCamera(screenFov(MAST_CAMERA.fov, aspect), aspect, 0.1, 100);
  cam.position.copy(MAST_CAMERA.position);
  cam.lookAt(MAST_CAMERA.target);
  cam.updateMatrixWorld();
  const { core, nodes } = layoutFor(aspect);
  return [...nodes, core].map(([x, y, d]) => {
    const dir = new Vector3(x, y, 0.5).unproject(cam).sub(cam.position).normalize();
    return cam.position.clone().addScaledVector(dir, d).add(toModel);
  });
}

/** A wire globe of unit radius: `meridians` great circles through the poles and `parallels` latitude rings. */
function globeGeometry(meridians: number, parallels: number) {
  const SEG = 48;
  const v: number[] = [];
  const ring = (at: (a: number) => [number, number, number]) => {
    for (let i = 0; i < SEG; i++)
      v.push(...at((i / SEG) * Math.PI * 2), ...at(((i + 1) / SEG) * Math.PI * 2));
  };
  for (let m = 0; m < meridians; m++) {
    const phi = (m / meridians) * Math.PI;
    ring((a) => [Math.cos(a) * Math.cos(phi), Math.sin(a), Math.cos(a) * Math.sin(phi)]);
  }
  for (let p = 1; p <= parallels; p++) {
    const lat = (p / (parallels + 1) - 0.5) * Math.PI;
    ring((a) => [Math.cos(a) * Math.cos(lat), Math.sin(lat), Math.sin(a) * Math.cos(lat)]);
  }
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(v, 3));
}

/** Where each node materialises: at the end of its link, a little short of its place, which it then settles into. */
function originsFor(slots: Vector3[], parents: readonly number[]) {
  const core = slots[slots.length - 1];
  return parents.map((p, i) => new Vector3().lerpVectors(p < 0 ? core : slots[p], slots[i], 0.72));
}

// One constellation per page: GPU objects and highlight state live at module level (like the ocean's uniforms),
// created on first use in the browser and kept for the page's life.
let objects:
  | {
      material: ShaderMaterial;
      geometry: InstancedBufferGeometry;
      lineMaterial: LineBasicMaterial;
      globes: { wide: BufferGeometry; tall: BufferGeometry };
    }
  | undefined;
function gpu() {
  if (objects) return objects;
  const geometry = new InstancedBufferGeometry();
  geometry.copy(new PlaneGeometry(1, 1) as unknown as InstancedBufferGeometry);
  const n = CONSTELLATION.length + 1; // + MY STACK
  geometry.setAttribute(
    "aCenter",
    new InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage),
  );
  geometry.setAttribute(
    "aState",
    new InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(DynamicDrawUsage),
  );
  geometry.setAttribute(
    "aSize",
    new InstancedBufferAttribute(new Float32Array(n), 1).setUsage(DynamicDrawUsage),
  );
  geometry.setAttribute(
    "aCell",
    // The atlas cell per instance; -1 marks MY STACK, which follows the icons shown on this screen (render loop).
    new InstancedBufferAttribute(
      Float32Array.from({ length: n }, (_, i) => i),
      1,
    ),
  );
  geometry.instanceCount = 0;
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uAtlas: { value: makeAtlas() },
      uCyan: { value: CYAN },
      uWhite: { value: WHITE },
      uDeep: { value: DEEP },
      uBrass: { value: BRASS },
      uDisc: { value: 0.4 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: false, // always over the ship: no mast, sail or rope ever cuts through a node (owner, 2026-10-25)
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    toneMapped: false,
  });
  const lineMaterial = new LineBasicMaterial({
    color: CYAN,
    transparent: true,
    opacity: 0,
    visible: false,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  });
  const globes = { wide: globeGeometry(4, 3), tall: globeGeometry(3, 1) };
  return (objects = { material, geometry, lineMaterial, globes });
}
/** Hover, selection and dimming, eased in and out by the render loop (reveal comes from GSAP); MY STACK last. */
const GLOW = [...CONSTELLATION, null].map(() => ({ hover: 0, selected: 0, dim: 0 }));
const ease = (
  g: { hover: number; selected: number; dim: number },
  k: number,
  h: boolean,
  s: boolean,
  d: boolean,
) => {
  g.hover += (+h - g.hover) * k;
  g.selected += (+s - g.selected) * k;
  g.dim += (+d - g.dim) * k;
};

/**
 * The network lives in ship-model space and rides with the hull (`hull`), except while the ship sails away: then it
 * stays where it hung in the sky as she leaves it astern, fading (owner, 2026-10-29: it used to sail off with her).
 * Coming home it is anchored to the ship again, so it fades back in round her mast whichever way she lies.
 */
export function Constellation({ hull }: { hull: RefObject<Group | null> }) {
  const canvas = useThree((s) => s.size);
  const aspect = visible(canvas).width / visible(canvas).height; // the visible screen's (bleed.ts)
  const count = iconCount(aspect);
  const slots = useMemo(() => slotsFor(aspect), [aspect]);
  const distances = useMemo(() => {
    const { core, nodes } = layoutFor(aspect);
    return [...nodes, core].map(([, , d]) => d);
  }, [aspect]);
  const parents = useMemo(() => parentsOf(layoutFor(aspect)).slice(0, count), [aspect, count]);
  const origins = useMemo(() => originsFor(slots, parents), [slots, parents]);

  const mesh = useRef<Mesh>(null);
  const globe = useRef<LineSegments>(null);
  const anchor = useRef<Group>(null);
  const lastDepart = useRef(0);

  // MY STACK is the instance right after the icons shown on this screen.
  useEffect(() => {
    const cells = gpu().geometry.getAttribute("aCell") as InstancedBufferAttribute;
    for (let i = 0; i < cells.count; i++) cells.setX(i, i === count ? -1 : i);
    cells.needsUpdate = true;
  }, [count]);

  useFrame(({ camera, clock, size: canvas }, delta) => {
    const size = visible(canvas);
    const { geometry, lineMaterial, material } = gpu();
    material.uniforms.uDisc.value = isTall(size.width / size.height) ? 0.9 : 0.4;
    const reveal = constellation.reveal;
    // Sailing away (depart rising) the anchor holds the pose she left it at; otherwise it follows the hull.
    const depart = constellation.depart;
    const leaving = depart > 0 && depart >= lastDepart.current;
    lastDepart.current = depart;
    const group = anchor.current;
    if (group && hull.current && !leaving) {
      group.matrix.copy(hull.current.matrixWorld);
      group.matrixWorld.copy(group.matrix);
    }
    const fade = 1 - depart;
    const shown = reveal > 0 && fade > 0;
    geometry.instanceCount = shown ? count + 1 : 0;
    lineMaterial.visible = shown; // the material, not the object, so the warm-up precompiles it
    if (!shown) {
      constellation.screen.length = 0;
      constellation.core.opacity = 0;
      return;
    }
    const centres = geometry.getAttribute("aCenter") as InstancedBufferAttribute;
    const states = geometry.getAttribute("aState") as InstancedBufferAttribute;
    const sizes = geometry.getAttribute("aSize") as InstancedBufferAttribute;
    const tan = Math.tan(MathUtils.degToRad((camera as PerspectiveCamera).fov) / 2);
    const state = useExp.getState().state;
    const selected = state.name === "techExplore" ? state.selected : undefined;
    const chosen = CONSTELLATION.findIndex((c, i) => i < count && c.id === selected);
    // A selected node keeps its path to MY STACK lit; the rest recede (a pick from the full list dims nothing).
    const path = chosen < 0 ? null : pathToCore(parents, chosen);
    const t = clock.elapsedTime;
    const k = 1 - Math.exp(-Math.min(delta, 0.1) * 10);
    for (let i = 0; i < count; i++) {
      const r = iconReveal(reveal, i, parents);
      const e = 1 - (1 - r) ** 3;
      // Out from the end of its link into place, then a slow, small drift (each icon its own phase).
      point.lerpVectors(origins[i], slots[i], e);
      point.x += 0.1 * Math.sin(t * 0.55 + i * 1.9) * e;
      point.y += 0.14 * Math.sin(t * 0.7 + i * 2.3) * e;
      point.z += 0.08 * Math.cos(t * 0.45 + i * 1.3) * e;
      centres.setXYZ(i, point.x, point.y, point.z);
      const g = GLOW[i];
      ease(g, k, constellation.hover === i, chosen === i, path !== null && !path.includes(i));
      states.setXYZW(i, r * fade, g.hover, g.selected, g.dim);
      // A set on-screen size at the icon's resting distance, so sizes stay in one gentle hierarchy on any screen.
      const px = iconPixels(distances[i], size.width, size.height);
      sizes.setX(i, (px * 2 * distances[i] * tan) / size.height);
      // Screen position and size for the DOM buttons and links (written in place: no garbage per frame).
      const s = (constellation.screen[i] ??= { x: 0, y: 0, size: 0, opacity: 0, link: 0 });
      toScreen(point, group?.matrixWorld, camera, canvas, s);
      s.size = px * (0.7 + 0.3 * r) * (1 + 0.1 * g.hover + 0.18 * g.selected);
      s.opacity = r * fade;
      s.link = linkReveal(reveal, i, parents);
    }
    constellation.screen.length = count;
    // MY STACK fades in first where it rests, with the same slow drift.
    const r = coreReveal(reveal);
    point.copy(slots[count]);
    point.y += 0.1 * Math.sin(t * 0.5);
    centres.setXYZ(count, point.x, point.y, point.z);
    const g = GLOW[CONSTELLATION.length];
    ease(g, k, constellation.coreHover, selected === STACK_ID, false);
    states.setXYZW(count, r * fade, g.hover, g.selected, 0);
    const px = iconPixels(distances[count], size.width, size.height) * 1.15;
    const metres = (px * 2 * distances[count] * tan) / size.height;
    sizes.setX(count, metres);
    const c = constellation.core;
    toScreen(point, group?.matrixWorld, camera, canvas, c);
    c.size = px * (0.7 + 0.3 * r) * (1 + 0.1 * g.hover + 0.18 * g.selected);
    c.opacity = r * fade;
    centres.needsUpdate = true;
    states.needsUpdate = true;
    sizes.needsUpdate = true;
    // The globe round MY STACK: faint, swaying gently (never spinning), opening with it.
    if (globe.current) {
      globe.current.position.copy(point);
      globe.current.scale.setScalar(metres * 0.62 * (0.6 + 0.4 * r));
      globe.current.rotation.set(0.35, 0.5 + 0.25 * Math.sin(t * 0.15), 0.2);
    }
    lineMaterial.opacity = 0.22 * r * fade;
  });

  return (
    <group ref={anchor} matrixAutoUpdate={false}>
      <lineSegments
        ref={globe}
        geometry={isTall(aspect) ? gpu().globes.tall : gpu().globes.wide}
        material={gpu().lineMaterial}
        frustumCulled={false}
        renderOrder={9}
      />
      <mesh
        ref={mesh}
        geometry={gpu().geometry}
        material={gpu().material}
        frustumCulled={false}
        renderOrder={10}
      />
    </group>
  );
}
