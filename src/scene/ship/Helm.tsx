"use client";

import { useLayoutEffect, useMemo, type Ref } from "react";
import { LatheGeometry, Vector2, type Group, type Mesh } from "three";
import { useShipGLTF } from "./gltf";

// Sketchfab "Ship steering wheel. Helm" by aryan_yadav (CC-BY-4.0, see ASSETS.md): 1.5 m wheel, hub 0.91 m above its base.
// Consolidated by assets-src/scripts/build-helm.mjs into a static `HelmStand` and a `Wheel` node pivoted at the hub.
export const HELM_URL = "/models/helm.glb";
// Poly Haven "Seadogs Compass" (CC0): a 9 cm hand compass, shown 2.5× on a turned post as a binnacle-style stand.
export const COMPASS_URL = "/models/seadogs-compass.glb";

/** Ship-local deck point under the helm (where the Pinnace's own helm box stood; removed from the model). */
export const HELM_BASE: [number, number, number] = [0, 5.56, -9.4];
/** Hub height above the deck, from the consolidated model. */
export const HUB_HEIGHT = 0.911;

const POST_HEIGHT = 1.02;
// Turned post profile (radius, height) in metres: foot, shaft, collar, cap.
const POST_PROFILE = [
  [0, 0],
  [0.13, 0],
  [0.13, 0.05],
  [0.07, 0.12],
  [0.055, 0.5],
  [0.07, 0.86],
  [0.1, 0.94],
  [0.12, POST_HEIGHT - 0.02],
  [0.12, POST_HEIGHT],
  [0, POST_HEIGHT],
].map(([r, h]) => new Vector2(r, h));

function CompassStand({ x, compass }: { x: number; compass: Group }) {
  return (
    <group position={[x, 0, 0.3]}>
      <mesh castShadow receiveShadow geometry={useMemo(() => new LatheGeometry(POST_PROFILE, 32), [])}>
        <meshStandardMaterial color="#5b3a22" roughness={0.65} />
      </mesh>
      <primitive
        object={compass}
        position={[0, POST_HEIGHT, 0]}
        rotation-y={x < 0 ? 0.4 : -0.4}
        scale={2.5}
      />
    </group>
  );
}

/** Outer group (`wheelRef`) = GSAP's landing nudge; inner group = the visitor's spin (Phase 2, useFrame physics). */
export function Helm({ wheelRef }: { wheelRef: Ref<Group> }) {
  const helm = useShipGLTF(HELM_URL);
  const compass = useShipGLTF(COMPASS_URL);
  const [left, right] = useMemo(() => [compass.scene.clone(), compass.scene.clone()], [compass.scene]);

  useLayoutEffect(() => {
    for (const root of [helm.scene, left, right])
      root.traverse((o) => {
        const mesh = o as Mesh;
        if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true;
      });
  }, [helm.scene, left, right]);

  return (
    <group position={HELM_BASE}>
      <primitive object={helm.nodes.HelmStand} />
      <group ref={wheelRef} name="WheelNudge" position={[0, HUB_HEIGHT, 0]}>
        <group name="WheelSpin">
          <primitive object={helm.nodes.Wheel} position={[0, 0, 0]} />
        </group>
      </group>
      <CompassStand x={-1.02} compass={left} />
      <CompassStand x={1.02} compass={right} />
    </group>
  );
}
