"use client";

import { useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BufferAttribute,
  Color,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  MaxEquation,
  MathUtils,
  Mesh,
  OneFactor,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
} from "three";
import { voyage } from "@/experience/route";
import { useExp } from "@/experience/store";
import { shipPlace } from "./Ship";

// The ship's wake (docs/PLAN.md Phase 4). A bounded history of where the stern has been, drawn each frame as a tapered
// ribbon (narrow at the stern, spreading and fading behind) into a small top-down texture centred on the ship; the
// ocean shader reads it as foam, broken up by its own foam noise, so the wake lies in the water and rides every wave.
// No fluid simulation, no second ocean. Nothing is drawn once the wake has faded.

/** Area the wake texture covers (m, square, centred on the ship) and its resolution on each quality tier. */
const AREA = 256;
const TIERS = {
  high: { points: 96, spacing: 1.5, life: 14, size: 512 },
  adaptive: { points: 48, spacing: 3, life: 10, size: 256 },
};
/** Quality steps from which the simpler wake is used (experience/quality.ts: no shadows, smaller FFT and below). */
const ADAPTIVE_FROM = 3;
/** The stern, ship-local z (m): the wake starts just aft of the transom. */
const STERN_Z = -17;
/** Half width (m) at the stern, how fast it spreads (m per m astern) and its limit. */
const WIDTH = { stern: 2.2, spread: 0.1, max: 10 };
/** Distance astern (m) over which the churned water settles (exponential). */
const SETTLE = 55;
/** Speeds (m/s) between which a fresh stretch of wake goes from nothing to full strength. */
const STRENGTH = [1, 18] as const;

type Point = { x: number; z: number; yaw: number; t: number; strength: number };

const vertexShader = /* glsl */ `
  attribute float aSide;
  attribute float aI;
  varying float vSide;
  varying float vI;
  void main() {
    vSide = aSide;
    vI = aI;
    gl_Position = vec4(position.xy, 0.0, 1.0); // already in the texture's clip space
  }
`;
const fragmentShader = /* glsl */ `
  varying float vSide;
  varying float vI;
  void main() {
    // Soft across the ribbon: the churned middle strongest, the edges dissolving into the sea.
    float across = 1.0 - smoothstep(0.3, 1.0, abs(vSide));
    gl_FragColor = vec4(vI * across, 0.0, 0.0, 1.0);
  }
`;

/** Shared with the ocean shader (ocean/Ocean.tsx): the texture, the area it covers (x, z, size) and whether to read it. */
export const wake = {
  target: new WebGLRenderTarget(TIERS.high.size, TIERS.high.size, { depthBuffer: false }),
  area: new Vector3(0, 0, AREA),
  on: 0,
};

const MAX = TIERS.high.points + 1; // + the live point at the stern
const positions = new Float32Array(MAX * 2 * 3);
const sides = new Float32Array(MAX * 2);
const intensities = new Float32Array(MAX * 2);
const geometry = new BufferGeometry();
geometry.setAttribute("position", new BufferAttribute(positions, 3));
geometry.setAttribute("aSide", new BufferAttribute(sides, 1));
geometry.setAttribute("aI", new BufferAttribute(intensities, 1));
{
  const index: number[] = [];
  for (let i = 0; i < MAX - 1; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  geometry.setIndex(index);
  for (let i = 0; i < MAX; i++) {
    sides[2 * i] = -1;
    sides[2 * i + 1] = 1;
  }
}
const material = new ShaderMaterial({
  vertexShader,
  fragmentShader,
  depthTest: false,
  depthWrite: false,
  side: DoubleSide, // the strip's winding flips with the direction of travel; never cull it
  blending: CustomBlending, // where the ribbon crosses itself in a turn, keep the stronger, never sum to a blaze
  blendEquation: MaxEquation,
  blendSrc: OneFactor,
  blendDst: OneFactor,
});
const ribbon = new Mesh(geometry, material);
ribbon.frustumCulled = false;
const scene = new Scene().add(ribbon);
const camera = new OrthographicCamera(); // unused by the shader; render() wants one

const history: Point[] = [];
const clearColor = new Color();

export function Wake() {
  const gl = useThree((s) => s.gl);
  // Compiled up front, so the first frame under way never stalls on it.
  useEffect(() => void gl.compile(scene, camera), [gl]);
  useEffect(
    () => () => {
      history.length = 0;
      wake.on = 0;
    },
    [],
  );

  useFrame(({ gl, clock }) => {
    const tier = useExp.getState().step >= ADAPTIVE_FROM ? TIERS.adaptive : TIERS.high;
    if (wake.target.width !== tier.size) wake.target.setSize(tier.size, tier.size);
    const now = clock.elapsedTime;
    if (shipPlace.cut) history.length = 0; // a jump (cut, restart): start afresh rather than streak across the sea

    const c = Math.cos(shipPlace.yaw);
    const s = Math.sin(shipPlace.yaw);
    const stern = { x: shipPlace.x + STERN_Z * s, z: shipPlace.z + STERN_Z * c };
    const strength = MathUtils.smoothstep(Math.abs(voyage.speed), STRENGTH[0], STRENGTH[1]);
    const last = history[0];
    if (!last ? strength > 0 : Math.hypot(stern.x - last.x, stern.z - last.z) >= tier.spacing) {
      history.unshift({ ...stern, yaw: shipPlace.yaw, t: now, strength });
      if (history.length > tier.points) history.length = tier.points;
    }
    while (history.length && now - history[history.length - 1].t > tier.life) history.pop();

    const live = history.length > 0 && history.some((p) => p.strength > 0.01);
    wake.on = live ? 1 : 0;
    if (!live) return;

    // Centre the texture on the ship; the ribbon is written straight into its clip space.
    wake.area.set(shipPlace.x, shipPlace.z, AREA);
    const half = AREA / 2;
    const points = [{ ...stern, yaw: shipPlace.yaw, t: now, strength }, ...history];
    let astern = 0;
    points.forEach((p, i) => {
      if (i > 0) astern += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
      const w = Math.min(WIDTH.stern + WIDTH.spread * astern, WIDTH.max);
      const age = MathUtils.clamp((now - p.t) / tier.life, 0, 1);
      // Rises over the first few metres off the transom, fades with age and with distance astern.
      const intensity =
        0.85 *
        p.strength *
        (1 - age) ** 1.5 *
        MathUtils.smoothstep(astern, 0, 3) *
        Math.exp(-astern / SETTLE);
      const px = Math.cos(p.yaw);
      const pz = -Math.sin(p.yaw); // the ship's port direction
      for (const [k, side] of [
        [0, -1],
        [1, 1],
      ] as const) {
        const v = 2 * i + k;
        positions[3 * v] = (p.x + side * w * px - shipPlace.x) / half;
        positions[3 * v + 1] = (p.z + side * w * pz - shipPlace.z) / half;
        intensities[v] = Math.max(intensity, 0);
      }
    });
    geometry.setDrawRange(0, (points.length - 1) * 6);
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aI.needsUpdate = true;

    const previous = gl.getRenderTarget();
    const autoClear = gl.autoClear;
    gl.getClearColor(clearColor);
    const clearAlpha = gl.getClearAlpha();
    gl.autoClear = true;
    gl.setRenderTarget(wake.target);
    gl.setClearColor(0x000000, 0); // R = wake foam
    gl.render(scene, camera);
    gl.setRenderTarget(previous);
    gl.setClearColor(clearColor, clearAlpha); // the main frame's clear is left as it was
    gl.autoClear = autoClear;
  });
  return null;
}
