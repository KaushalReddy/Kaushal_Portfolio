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

// The ship's wake (docs/PLAN.md Phase 4). A bounded history of where the stern has been, drawn each frame as one ribbon
// into a small top-down texture centred on the ship: red is the churned water behind the stern (narrow, spreading and
// settling astern), green the two arms of the Kelvin wake, the bow waves running out at 19.5° on either side from the
// stem. The ocean shader reads it as foam and aerated water broken up by its own noise, so the wake lies in the water
// and rides every wave. No fluid simulation, no second ocean. Nothing is drawn once the wake has faded.

/** Area the wake texture covers (m, square, centred on the ship) and its resolution on each quality tier. */
const AREA = 256;
const TIERS = {
  high: { points: 96, spacing: 1.5, life: 14, size: 512 },
  adaptive: { points: 48, spacing: 3, life: 10, size: 256 },
};
/** Quality steps from which the simpler wake is used (experience/quality.ts: no shadows, smaller FFT and below). */
const ADAPTIVE_FROM = 3;
/** The stern and the stem, ship-local z (m): the churned wake starts just aft of the transom, the bow waves at the stem. */
const STERN_Z = -17;
const BOW_Z = 15;
/** Half width (m) of the churned wake at the stern, how fast it spreads (m per m astern) and its limit. */
const WIDTH = { stern: 2.6, spread: 0.12, max: 12 };
/** The Kelvin arms: half width at the stem (m, the half beam) and tan 19.47°, their angle to the track. */
const ARMS = { stem: 4.2, spread: 0.354 };
/** Distance astern (m) over which the churned water settles, and over which the bow waves die away (exponential). */
const SETTLE = 70;
const ARMS_FADE = 60;
/** Speeds (m/s) between which a fresh stretch of wake goes from nothing to full strength. */
const STRENGTH = [0.5, 7] as const; // full at the film's cruising speed (sequences/journey.ts)

type Point = { x: number; z: number; yaw: number; t: number; strength: number };

const vertexShader = /* glsl */ `
  attribute float aSide;
  attribute vec3 aI;
  varying float vSide;
  varying vec3 vI;
  void main() {
    vSide = aSide;
    vI = aI;
    gl_Position = vec4(position.xy, 0.0, 1.0); // already in the texture's clip space
  }
`;
const fragmentShader = /* glsl */ `
  varying float vSide;
  varying vec3 vI; // churn, arms, the churn's half width as a share of the ribbon's
  void main() {
    float x = abs(vSide);
    // The churn: strongest in the middle, its edges dissolving into the sea.
    float churn = 1.0 - smoothstep(0.35 * vI.z, vI.z, x);
    // The arms: a crest at the ribbon's edges, sharp outside, trailing a little inside (the bow wave's back).
    float arms = smoothstep(0.8, 0.96, x) * (1.0 - smoothstep(0.97, 1.0, x));
    gl_FragColor = vec4(vI.x * churn, vI.y * arms, 0.0, 1.0);
  }
`;

/** Shared with the ocean shader (ocean/Ocean.tsx): the texture, the area it covers (x, z, size) and whether to read it. */
export const wake = {
  target: new WebGLRenderTarget(TIERS.high.size, TIERS.high.size, { depthBuffer: false }),
  area: new Vector3(0, 0, AREA),
  on: 0,
};

const MAX = TIERS.high.points + 2; // + the live points at the stem and the stern
const positions = new Float32Array(MAX * 2 * 3);
const sides = new Float32Array(MAX * 2);
const intensities = new Float32Array(MAX * 2 * 3);
const geometry = new BufferGeometry();
geometry.setAttribute("position", new BufferAttribute(positions, 3));
geometry.setAttribute("aSide", new BufferAttribute(sides, 1));
geometry.setAttribute("aI", new BufferAttribute(intensities, 3));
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
  blending: CustomBlending, // where the ribbon crosses itself in a turn, keep the stronger (per channel), never sum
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
    const strength = MathUtils.smoothstep(voyage.ground, STRENGTH[0], STRENGTH[1]);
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
    const bow = { x: shipPlace.x + BOW_Z * s, z: shipPlace.z + BOW_Z * c };
    const points = [
      { ...bow, yaw: shipPlace.yaw, t: now, strength },
      { ...stern, yaw: shipPlace.yaw, t: now, strength },
      ...history,
    ];
    let astern = STERN_Z - BOW_Z; // metres behind the stern (negative alongside the hull)
    points.forEach((p, i) => {
      if (i > 0) astern += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
      const fromBow = astern + BOW_Z - STERN_Z;
      const churnWidth = Math.min(WIDTH.stern + WIDTH.spread * Math.max(astern, 0), WIDTH.max);
      const w = Math.max(ARMS.stem + ARMS.spread * fromBow, churnWidth);
      const age = MathUtils.clamp((now - p.t) / tier.life, 0, 1);
      const fade = p.strength * (1 - age) ** 1.5;
      // Churn rises over the first few metres off the transom (none alongside the hull) and settles astern.
      const churn = 0.9 * fade * MathUtils.smoothstep(astern, 0, 3) * Math.exp(-Math.max(astern, 0) / SETTLE);
      // The bow waves build along the hull and die away astern.
      const arms = 0.8 * fade * MathUtils.smoothstep(fromBow, 0, 8) * Math.exp(-fromBow / ARMS_FADE);
      const px = Math.cos(p.yaw);
      const pz = -Math.sin(p.yaw); // the ship's port direction
      for (const [k, side] of [
        [0, -1],
        [1, 1],
      ] as const) {
        const v = 2 * i + k;
        positions[3 * v] = (p.x + side * w * px - shipPlace.x) / half;
        positions[3 * v + 1] = (p.z + side * w * pz - shipPlace.z) / half;
        intensities[3 * v] = Math.max(churn, 0);
        intensities[3 * v + 1] = Math.max(arms, 0);
        intensities[3 * v + 2] = churnWidth / w;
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
    gl.setClearColor(0x000000, 0); // R = churn, G = bow waves
    gl.render(scene, camera);
    gl.setRenderTarget(previous);
    gl.setClearColor(clearColor, clearAlpha); // the main frame's clear is left as it was
    gl.autoClear = autoClear;
  });
  return null;
}
