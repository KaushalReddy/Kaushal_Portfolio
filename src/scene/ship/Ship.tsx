"use client";

import { useState, type Ref } from "react";
import { useCursor, useGLTF } from "@react-three/drei";
import type { Group } from "three";
import { useExp } from "@/experience/store";

// shortcut: primitive greybox ship, replaced by the rigged ship.glb in Phase 1/2 (same object names: Wheel, Mast, Sail).
export function Ship({ wheelRef }: { wheelRef: Ref<Group> }) {
  const crate = useGLTF("/models/sample-crate.glb"); // Phase 0 pipeline proof (Meshopt-compressed)
  const canTakeHelm = useExp((s) => s.state.name === "arrival");
  const [hovered, setHovered] = useState(false);
  useCursor(hovered && canTakeHelm);

  return (
    <group>
      <mesh position={[0, 0.2, 0]}>
        <boxGeometry args={[2.6, 1.4, 8]} />
        <meshStandardMaterial color="#4a2c1a" roughness={0.85} />
      </mesh>
      <mesh name="Mast" position={[0, 4, -0.5]}>
        <cylinderGeometry args={[0.09, 0.13, 7.4]} />
        <meshStandardMaterial color="#3b2416" />
      </mesh>
      <mesh name="Sail" position={[0, 6.2, -0.35]}>
        <boxGeometry args={[2.8, 0.35, 0.35]} />
        <meshStandardMaterial color="#efe6d2" />
      </mesh>
      <primitive object={crate.scene} position={[0.7, 1.3, -2.4]} scale={0.6} />

      <group
        ref={wheelRef}
        name="Wheel"
        position={[0, 1.9, 3]}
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

useGLTF.preload("/models/sample-crate.glb");
