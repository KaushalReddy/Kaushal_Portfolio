"use client";

import { useLayoutEffect, useRef, useState, type Ref } from "react";
import { useCursor, useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils, type Group, type Mesh, type MeshStandardMaterial } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { PROFILES } from "@/experience/quality";
import { useExp } from "@/experience/store";
import { DRAFT, INERTIA, targetPose } from "./buoyancy";

// Poly Haven "Ship Pinnace" (CC0, see ASSETS.md): metres, bow towards +z, keel at y = -2.4.
export const SHIP_URL = "/models/ship-pinnace.glb";
/** Greybox wheel stand-in on the quarterdeck; Phase 2 replaces it with the wheel split out of the model in Blender. */
export const HELM_POSITION: [number, number, number] = [0, 6.4, -9.6];

const ktx2 = new KTX2Loader().setTranscoderPath("/basis/");

// The sail texture is weathered grey; a >1 cream multiplier lifts it to clean canvas without a new texture.
const SAIL_TINT = [1.85, 1.7, 1.38] as const;

export function Ship({ wheelRef }: { wheelRef: Ref<Group> }) {
  const gl = useThree((s) => s.gl);
  // Cast: drei types expect three-stdlib's copy of the same KTX2Loader class.
  const { scene } = useGLTF(SHIP_URL, false, true, (loader) =>
    loader.setKTX2Loader(ktx2.detectSupport(gl) as never),
  );
  const hull = useRef<Group>(null);

  useLayoutEffect(() => {
    scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true; // only rendered when the profile enables shadows
      const mat = mesh.material as MeshStandardMaterial;
      if (mat.name !== "ship_pinnace_sails") return;
      // The source leaves metallicFactor at its default of 1, so the texture made the canvas part-metal and dark.
      mat.metalness = 0;
      mesh.castShadow = false; // zero-thickness double-sided canvas shadows itself into grey; masts and hull still cast
      mat.roughness = 0.85;
      mat.color.setRGB(...SAIL_TINT);
    });
  }, [scene]);

  const canTakeHelm = useExp((s) => s.state.name === "arrival");
  const [hovered, setHovered] = useState(false);
  useCursor(hovered && canTakeHelm);

  // Rides the same Gerstner surface the ocean shader draws (same clock, same wave count).
  useFrame(({ clock }, dt) => {
    const g = hull.current;
    if (!g) return;
    const pose = targetPose(clock.elapsedTime, PROFILES[useExp.getState().quality].waves);
    const step = Math.min(dt, 0.1); // no lurch after a stalled frame
    g.position.y = MathUtils.damp(g.position.y, pose.y, INERTIA, step);
    g.rotation.x = MathUtils.damp(g.rotation.x, pose.pitch, INERTIA, step);
    g.rotation.z = MathUtils.damp(g.rotation.z, pose.roll, INERTIA, step);
  });

  return (
    <group ref={hull} position-y={-DRAFT}>
      <primitive object={scene} />

      <group
        ref={wheelRef}
        name="Wheel"
        position={HELM_POSITION}
        scale={1.4}
        onClick={(e) => {
          e.stopPropagation();
          useExp.getState().dispatch({ type: "WHEEL" });
        }}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
      >
        <mesh>
          <torusGeometry args={[0.55, 0.05, 12, 32]} />
          <meshStandardMaterial color="#5a3420" />
        </mesh>
        {Array.from({ length: 8 }, (_, i) => (
          <mesh key={i} rotation={[0, 0, (i * Math.PI) / 4]}>
            <cylinderGeometry args={[0.025, 0.025, 1.45]} />
            <meshStandardMaterial color={i % 2 ? "#5a3420" : "#b08d57"} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
