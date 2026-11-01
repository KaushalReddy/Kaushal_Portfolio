"use client";

import { useEffect, useLayoutEffect, useRef, type Ref } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils, Matrix4, type Group, type Mesh, type MeshStandardMaterial } from "three";
import { profileOf, useExp } from "@/experience/store";
import { measureHull } from "../ocean/hull";
import { oceanSim } from "../ocean/fft";
import { audio } from "@/audio/audio";
import { routePose, voyage } from "@/experience/route";
import { DRAFT, INERTIA, poseFromFFT, targetPose } from "./buoyancy";
import { useTexture } from "@react-three/drei";
import { DECK_DETAIL, addDeckDetail, prepareDetailTexture } from "./deckDetail";
import { DECK_MATERIAL, addDissolve } from "./dissolve";
import { useShipGLTF } from "./gltf";
import { HELM_BASE, Helm } from "./Helm";
import { loadHelmTextures, swapHelmTextures, updateFades } from "./hiTextures";
import { smoothBraces } from "./ropes";
import { prepareSail, sail } from "./sail";
import { Constellation } from "../tech/Constellation";

// Poly Haven "Ship Pinnace" (CC0, see ASSETS.md): metres, bow towards +z, keel at y = -2.4.
export const SHIP_URL = "/models/ship-pinnace.glb";
/** The hull's damped transform, written here every frame (buoyancy owns it); CameraRig only reads it. */
export const shipPose = new Matrix4().makeTranslation(0, -DRAFT, 0);
/**
 * Where the ship lies on its route this frame (experience/route.ts, from GSAP's voyage.u), without the bob: the
 * follow camera, the wake, the birds and the ocean's hull mask read it. `cut` is set for one frame after a jump
 * (a reduced-motion cut or a restart), so trails restart instead of streaking.
 */
export const shipPlace = { x: 0, z: 0, yaw: 0, cut: false };
/** Outward heel in a bend (rad per (rad/s × m/s)) and its limit: restrained, a hint of weight, not a race boat. */
const BANK = 0.006;
const MAX_BANK = 0.06;
/** Bow up as she gathers way, down as she slows (rad per m/s²), and its limit. */
const TRIM = 0.012;
const MAX_TRIM = 0.025;
/**
 * Under sail (scaled by speed, nothing at rest): a steady heel from the wind in the canvas, and the long slow roll and
 * shorter pitch of a ship driving through a seaway (rad, s). Layered on the buoyancy, so she never sits bolt upright.
 */
const UNDER_SAIL = {
  speeds: [1, 6], // fully under sail at the film's cruising speed
  heel: 0.03,
  roll: 0.03,
  rollPeriod: 7.5,
  pitch: 0.012,
  pitchPeriod: 5.3,
};
/** How quickly the heading follows the direction she moves in (1/s), and the speed (m/s) below which it holds. */
const HELM_RATE = 3;
const STEERAGE = 0.4;
/** States that play a cinematic: no random hull creaks over them. */
const CINEMATIC = new Set(["loading", "enteringHelm", "sailReveal", "departing", "travelling"]);
let lastX = 0;
let lastZ = 0;
let heading: number | null = null;
let lastYaw = 0;
let bank = 0;
/**
 * 0 at sea, 1 moored at the harbour berth: a sheltered basin takes most of the swell, so she heaves, pitches and rolls
 * at a quarter there, which keeps her rail on the mooring lines (fixed in the world, scene/ports/islands.ts).
 */
let moored = 0;
const MOORED_MOTION = 0.25;
let trim = 0;
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// The sail texture is weathered grey; a >1 cream multiplier lifts it to clean canvas without a new texture.
const SAIL_TINT = [1.85, 1.7, 1.38] as const;

export function Ship({ wheelRef }: { wheelRef: Ref<Group> }) {
  const gl = useThree((s) => s.gl);
  const maxAnisotropy = gl.capabilities.getMaxAnisotropy();
  const { scene } = useShipGLTF(SHIP_URL);
  const detail = useTexture(DECK_DETAIL, (t) =>
    (Array.isArray(t) ? t : [t]).forEach((x) => prepareDetailTexture(x, maxAnisotropy)),
  );
  const hull = useRef<Group>(null);

  useLayoutEffect(() => {
    scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true; // faded out (not switched off) on steps without shadows
      const mat = mesh.material as MeshStandardMaterial;
      // KTX2 textures carry mipmaps; add the GPU's maximum anisotropy so decks and hull stay sharp at grazing angles.
      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap])
        if (tex) tex.anisotropy = maxAnisotropy;
      if (mat.name === "ship_pinnace_deck")
        addDeckDetail(mat, detail.normal, detail.roughness, [HELM_BASE[0], HELM_BASE[2]]);
      if (mat.name !== "ship_pinnace_sails") return;
      // The source leaves metallicFactor at its default of 1, so the texture made the canvas part-metal and dark.
      mat.metalness = 0;
      mat.roughness = 0.85;
      mat.color.setRGB(...SAIL_TINT);
      prepareSail(mesh, scene); // the main topsail furls and unfurls (sail.ts)
    });
    measureHull(scene, DRAFT); // the waterline profile the ocean uses for the hull edge
    if (!scene.getObjectByName("Brace")) scene.add(...smoothBraces(scene));
    // Everything but the deck planks dissolves round the camera during the glide (dissolve.ts).
    hull.current?.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh && (mesh.material as MeshStandardMaterial).name !== DECK_MATERIAL)
        addDissolve(mesh.material as MeshStandardMaterial);
    });
  }, [scene, maxAnisotropy, detail]);

  // 4K deck and bulwark maps stream in once the glide starts; arrival never waits for them.
  const fades = useRef<ReturnType<typeof swapHelmTextures>>([]);
  const pendingSwap = useRef<Awaited<ReturnType<typeof loadHelmTextures>> | null>(null);
  useEffect(() => {
    let started = false;
    const start = (name: string) => {
      if (started || (name !== "enteringHelm" && name !== "intro")) return;
      started = true;
      loadHelmTextures(gl)
        .then((maps) => (pendingSwap.current = maps))
        .catch(() => {}); // the 2K maps stay
    };
    start(useExp.getState().state.name);
    return useExp.subscribe((s) => start(s.state.name));
  }, [gl]);

  // Rides the same Gerstner surface the ocean shader draws (same clock, same wave count).
  useFrame(({ clock }, dt) => {
    sail.time.value = clock.elapsedTime;
    if (pendingSwap.current) {
      fades.current = swapHelmTextures(scene, pendingSwap.current, clock.elapsedTime);
      pendingSwap.current = null;
    }
    if (fades.current.length) fades.current = updateFades(fades.current, clock.elapsedTime);
    const g = hull.current;
    if (!g) return;
    const step = Math.min(dt, 0.1); // no lurch after a stalled frame
    // On the route, or on a voyage to an island (GSAP owns voyage.u / voyage.p; this loop only reads them and
    // derives speed and heading).
    if (voyage.course) voyage.course.pose(voyage.p, shipPlace);
    else routePose(voyage.u, shipPlace);
    const dx = shipPlace.x - lastX;
    const dz = shipPlace.z - lastZ;
    const moved = Math.hypot(dx, dz);
    shipPlace.cut = moved > 40; // a cut, not a speed: one frame never covers 40 m
    const ground = step > 0 && !shipPlace.cut ? moved / step : 0;
    if (step > 0) {
      const before = voyage.ground;
      voyage.speed = MathUtils.damp(voyage.speed, ground, 6, step); // she only ever sails forward
      voyage.ground = MathUtils.damp(voyage.ground, ground, 6, step);
      trim = MathUtils.damp(
        trim,
        MathUtils.clamp((-TRIM * (voyage.ground - before)) / step, -MAX_TRIM, MAX_TRIM),
        2,
        step,
      );
    }
    // The bow follows the way she moves; at rest it lies along the route.
    const along = shipPlace.yaw;
    const want = ground > STEERAGE ? Math.atan2(dx, dz) : along;
    if (heading === null || shipPlace.cut) heading = along;
    else heading += turnTo(heading, want) * (1 - Math.exp(-HELM_RATE * step));
    shipPlace.yaw = heading;
    const yawRate = step > 0 && !shipPlace.cut ? turnTo(lastYaw, shipPlace.yaw) / step : 0;
    lastX = shipPlace.x;
    lastZ = shipPlace.z;
    lastYaw = shipPlace.yaw;
    // The soundscape follows the motion itself (wind and wake with the speed), not a timer.
    audio.sailing(voyage.ground, step, !CINEMATIC.has(useExp.getState().state.name));
    bank = MathUtils.damp(
      bank,
      MathUtils.clamp(BANK * yawRate * voyage.ground, -MAX_BANK, MAX_BANK),
      1.5,
      step,
    );
    // FFT sea: heights read back from the GPU under the probes (1–2 frames old, smoothed by the damping below); else
    // the Gerstner sea. Both sample where the ship is now.
    const sim = oceanSim.current;
    sim?.placeProbes(shipPlace);
    const pose = sim?.ready
      ? poseFromFFT(sim.heights, clock.elapsedTime, shipPlace)
      : targetPose(clock.elapsedTime, profileOf(useExp.getState()).waves, shipPlace);
    g.position.x = shipPlace.x;
    g.position.z = shipPlace.z;
    g.rotation.y = shipPlace.yaw; // rotation order YXZ: pitch and roll stay the ship's own at any heading
    moored = MathUtils.damp(moored, voyage.course && voyage.p >= 1 ? 1 : 0, 0.8, step);
    const motion = 1 - (1 - MOORED_MOTION) * moored;
    g.position.y = MathUtils.damp(g.position.y, pose.y * motion, INERTIA, step);
    const t = clock.elapsedTime;
    const way = MathUtils.smoothstep(voyage.ground, UNDER_SAIL.speeds[0], UNDER_SAIL.speeds[1]);
    const sway = (amp: number, period: number, phase = 0) =>
      amp * Math.sin((2 * Math.PI * t) / period + phase);
    const pitch = pose.pitch + trim + way * sway(UNDER_SAIL.pitch, UNDER_SAIL.pitchPeriod, 1);
    const roll = pose.roll + bank + way * (UNDER_SAIL.heel + sway(UNDER_SAIL.roll, UNDER_SAIL.rollPeriod));
    g.rotation.x = MathUtils.damp(g.rotation.x, pitch * motion, INERTIA, step);
    g.rotation.z = MathUtils.damp(g.rotation.z, roll * motion, INERTIA, step);
    g.updateMatrix();
    shipPose.copy(g.matrix);
  });

  return (
    <>
      <group ref={hull} position-y={-DRAFT} rotation-order="YXZ">
        <primitive object={scene} />

        <Helm wheelRef={wheelRef} />
      </group>
      <Constellation hull={hull} />
    </>
  );
}
