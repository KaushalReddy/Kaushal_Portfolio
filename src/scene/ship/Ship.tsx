"use client";

import { useLayoutEffect, useRef, type Ref } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils, Matrix4, type Group, type Mesh, type MeshStandardMaterial } from "three";
import { PROFILES } from "@/experience/quality";
import { useExp } from "@/experience/store";
import { measureHull } from "../ocean/hull";
import { oceanSim } from "../ocean/fft";
import { DRAFT, INERTIA, poseFromHeights, targetPose } from "./buoyancy";
import { useTexture } from "@react-three/drei";
import { DECK_DETAIL, addDeckDetail, prepareDetailTexture } from "./deckDetail";
import { useShipGLTF } from "./gltf";
import { HELM_BASE, Helm } from "./Helm";

// Poly Haven "Ship Pinnace" (CC0, see ASSETS.md): metres, bow towards +z, keel at y = -2.4.
export const SHIP_URL = "/models/ship-pinnace.glb";
/** The hull's damped transform, written here every frame (buoyancy owns it); CameraRig only reads it. */
export const shipPose = new Matrix4().makeTranslation(0, -DRAFT, 0);

// The sail texture is weathered grey; a >1 cream multiplier lifts it to clean canvas without a new texture.
const SAIL_TINT = [1.85, 1.7, 1.38] as const;

export function Ship({ wheelRef }: { wheelRef: Ref<Group> }) {
  const maxAnisotropy = useThree((s) => s.gl.capabilities.getMaxAnisotropy());
  const { scene } = useShipGLTF(SHIP_URL);
  const detail = useTexture(DECK_DETAIL, (t) =>
    (Array.isArray(t) ? t : [t]).forEach((x) => prepareDetailTexture(x, maxAnisotropy)),
  );
  const hull = useRef<Group>(null);

  useLayoutEffect(() => {
    scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true; // only rendered when the profile enables shadows
      const mat = mesh.material as MeshStandardMaterial;
      // KTX2 textures carry mipmaps; add the GPU's maximum anisotropy so decks and hull stay sharp at grazing angles.
      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap])
        if (tex) tex.anisotropy = maxAnisotropy;
      if (mat.name === "ship_pinnace_deck")
        addDeckDetail(mat, detail.normal, detail.roughness, [HELM_BASE[0], HELM_BASE[2]]);
      if (mat.name !== "ship_pinnace_sails") return;
      // The source leaves metallicFactor at its default of 1, so the texture made the canvas part-metal and dark.
      mat.metalness = 0;
      mesh.castShadow = false; // zero-thickness double-sided canvas shadows itself into grey; masts and hull still cast
      mat.roughness = 0.85;
      mat.color.setRGB(...SAIL_TINT);
    });
    measureHull(scene, DRAFT); // the waterline profile the ocean uses for the hull edge
  }, [scene, maxAnisotropy, detail]);

  // Rides the same Gerstner surface the ocean shader draws (same clock, same wave count).
  useFrame(({ clock }, dt) => {
    const g = hull.current;
    if (!g) return;
    // FFT sea: heights read back from the GPU (1–2 frames old, smoothed by the damping below); else the Gerstner sea.
    const sim = oceanSim.current;
    const pose = sim?.ready
      ? poseFromHeights(sim.heights)
      : targetPose(clock.elapsedTime, PROFILES[useExp.getState().quality].waves);
    const step = Math.min(dt, 0.1); // no lurch after a stalled frame
    g.position.y = MathUtils.damp(g.position.y, pose.y, INERTIA, step);
    g.rotation.x = MathUtils.damp(g.rotation.x, pose.pitch, INERTIA, step);
    g.rotation.z = MathUtils.damp(g.rotation.z, pose.roll, INERTIA, step);
    g.updateMatrix();
    shipPose.copy(g.matrix);
  });

  return (
    <group ref={hull} position-y={-DRAFT}>
      <primitive object={scene} />

      <Helm wheelRef={wheelRef} />
    </group>
  );
}
