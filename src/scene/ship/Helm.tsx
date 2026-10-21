"use client";

import { useLayoutEffect, useMemo, type Ref } from "react";
import {
  Color,
  LatheGeometry,
  MeshPhysicalMaterial,
  NoColorSpace,
  RepeatWrapping,
  TorusGeometry,
  Vector2,
  type Group,
  type Mesh,
  type MeshStandardMaterial,
  type Texture,
} from "three";
import { useTexture } from "@react-three/drei";
import { DECK_DETAIL } from "./deckDetail";
import { useShipGLTF } from "./gltf";

// Sketchfab "Ship steering wheel. Helm" by aryan_yadav (CC-BY-4.0, see ASSETS.md): 1.5 m wheel, hub 0.91 m above its base.
// Consolidated by assets-src/scripts/build-helm.mjs into a static `HelmStand` and a `Wheel` node pivoted at the hub.
export const HELM_URL = "/models/helm.glb";
// Poly Haven "Seadogs Compass" (CC0): a 9 cm hand compass, set in the bowl of a binnacle pedestal (built here).
export const COMPASS_URL = "/models/seadogs-compass.glb";
// Poly Haven "Wooden Lantern 01" (CC0), on the deck by the starboard bulwark.
export const LANTERN_URL = "/models/wooden-lantern.glb";

/** Ship-local deck point under the helm (where the Pinnace's own helm box stood; removed from the model). */
export const HELM_BASE: [number, number, number] = [0, 5.56, -8.6];
/** Hub height above the deck, from the consolidated model. */
export const HUB_HEIGHT = 0.911;
/** The plank platform the helm stands on (see Dais). */
const DAIS_HEIGHT = 0.12;

/** The helm's central hub (helm_7 after consolidation): a worn brass cap; every other helm material is wood. */
const HUB_MATERIAL = "helm_7";

/** Dark walnut with a varnished clear coat, keeping the model's own grain, normal and roughness maps. */
function walnut(src: MeshStandardMaterial) {
  return new MeshPhysicalMaterial({
    name: src.name,
    map: src.map,
    normalMap: src.normalMap,
    roughnessMap: src.roughnessMap,
    aoMap: src.aoMap,
    color: new Color(0.42, 0.3, 0.22), // darkens and de-saturates the bright orange-brown bake towards walnut
    roughness: 0.75,
    metalness: 0,
    clearcoat: 0.65,
    clearcoatRoughness: 0.28,
  });
}

/** Brass, slightly worn: the wood map's variation survives as tarnish in roughness and tint. */
function brass(src: MeshStandardMaterial) {
  return new MeshPhysicalMaterial({
    name: src.name,
    map: src.map,
    normalMap: src.normalMap,
    roughnessMap: src.roughnessMap,
    color: new Color(0.95, 0.72, 0.38),
    metalness: 0.92,
    roughness: 0.42,
    clearcoat: 0.2,
    clearcoatRoughness: 0.5,
  });
}

// Binnacle pedestal profile (radius, height) in metres: plinth, waisted column, collar, and the bowl the compass sits in.
const BINNACLE_HEIGHT = 1.02;
const PEDESTAL = [
  [0, 0],
  [0.2, 0],
  [0.2, 0.04],
  [0.17, 0.07],
  [0.16, 0.11],
  [0.12, 0.16],
  [0.1, 0.3],
  [0.085, 0.55],
  [0.095, 0.76],
  [0.13, 0.84],
  [0.15, 0.88],
  [0.15, 0.9],
  [0, 0.9],
].map(([r, h]) => new Vector2(r, h));
const BOWL = [
  [0.0, BINNACLE_HEIGHT - 0.12],
  [0.11, BINNACLE_HEIGHT - 0.12],
  [0.16, BINNACLE_HEIGHT - 0.07],
  [0.175, BINNACLE_HEIGHT - 0.02],
  [0.17, BINNACLE_HEIGHT],
  [0.155, BINNACLE_HEIGHT],
  [0.15, BINNACLE_HEIGHT - 0.03],
  [0.0, BINNACLE_HEIGHT - 0.03],
].map(([r, h]) => new Vector2(r, h));

function Binnacle({
  x,
  y,
  compass,
  wood,
  metal,
}: {
  x: number;
  y: number;
  compass: Group;
  wood: MeshPhysicalMaterial;
  metal: MeshPhysicalMaterial;
}) {
  // 8 sides: a turned-and-faceted pedestal, not a smooth placeholder cylinder.
  const pedestal = useMemo(() => new LatheGeometry(PEDESTAL, 8), []);
  const bowl = useMemo(() => new LatheGeometry(BOWL, 40), []);
  const ring = useMemo(() => new TorusGeometry(0.135, 0.012, 8, 40).rotateX(Math.PI / 2), []);
  return (
    <group position={[x, y, 0.3]} rotation-y={Math.PI / 8}>
      <mesh castShadow receiveShadow geometry={pedestal} material={wood} />
      <mesh castShadow receiveShadow geometry={bowl} material={metal} />
      <mesh castShadow geometry={ring} material={metal} position-y={0.86} />
      <primitive
        object={compass}
        position={[0, BINNACLE_HEIGHT - 0.03, 0]}
        rotation-y={x < 0 ? 0.4 : -0.4}
        scale={2.6}
      />
    </group>
  );
}

// A low plank platform under the helm: it stands over the model's companionway hatch, whose light coaming otherwise
// framed the wheel's base. Weathered-planks detail maps (CC0, already used for the deck) on a deck-toned base colour.
function Dais() {
  const [normalMap, roughnessMap] = useTexture([DECK_DETAIL.normal, DECK_DETAIL.roughness], (t) => {
    for (const x of Array.isArray(t) ? t : [t]) {
      x.wrapS = x.wrapT = RepeatWrapping;
      x.repeat.set(1.4, 0.9);
      x.colorSpace = NoColorSpace;
    }
  });
  return (
    <mesh position={[0, 0.06, 0.15]} receiveShadow castShadow>
      <boxGeometry args={[2.9, 0.12, 1.75]} />
      <meshStandardMaterial
        color="#57493b"
        roughness={0.85}
        normalMap={normalMap}
        normalScale={new Vector2(1.6, 1.6)}
        roughnessMap={roughnessMap}
      />
    </mesh>
  );
}

/** Outer group (`wheelRef`) = GSAP's landing nudge; inner group = the visitor's spin (Phase 2, useFrame physics). */
export function Helm({ wheelRef }: { wheelRef: Ref<Group> }) {
  const helm = useShipGLTF(HELM_URL);
  const compass = useShipGLTF(COMPASS_URL);
  const lantern = useShipGLTF(LANTERN_URL);
  const [left, right] = useMemo(() => [compass.scene.clone(), compass.scene.clone()], [compass.scene]);

  // Materials for the whole helm group: walnut for wood, brass for the hub; the pedestals reuse the spoke wood.
  const { binnacleWood, binnacleBrass } = useMemo(() => {
    const replaced = new Map<string, MeshPhysicalMaterial>();
    helm.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as MeshStandardMaterial;
      if (!replaced.has(src.name))
        replaced.set(src.name, src.name === HUB_MATERIAL ? brass(src) : walnut(src));
      mesh.material = replaced.get(src.name)!;
    });
    const anyWood = [...replaced.values()].find((m) => m.name !== HUB_MATERIAL)!;
    const hub = replaced.get(HUB_MATERIAL) ?? anyWood;
    return {
      // Lighter and less glossy than the wheel: at this size the clear coat read as black lacquer.
      binnacleWood: Object.assign(anyWood.clone(), {
        clearcoat: 0.3,
        clearcoatRoughness: 0.4,
        color: new Color(0.62, 0.46, 0.34),
      }),
      binnacleBrass: new MeshPhysicalMaterial({
        color: new Color(0.55, 0.38, 0.16), // aged brass: darker and rougher, so the sky reflection does not read white
        metalness: 0.9,
        roughness: 0.5,
        envMapIntensity: 0.55,
        roughnessMap: hub.map as Texture | null,
      }),
    };
  }, [helm.scene]);

  useLayoutEffect(() => {
    for (const root of [helm.scene, left, right, lantern.scene])
      root.traverse((o) => {
        const mesh = o as Mesh;
        if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true;
      });
  }, [helm.scene, left, right, lantern.scene]);

  return (
    <group position={HELM_BASE}>
      <primitive object={helm.nodes.HelmStand} position-y={DAIS_HEIGHT} />
      <group ref={wheelRef} name="WheelNudge" position={[0, HUB_HEIGHT + DAIS_HEIGHT, 0]}>
        <group name="WheelSpin">
          <primitive object={helm.nodes.Wheel} position={[0, 0, 0]} />
        </group>
      </group>
      <Binnacle y={DAIS_HEIGHT} x={-1.02} compass={left} wood={binnacleWood} metal={binnacleBrass} />
      <Binnacle y={DAIS_HEIGHT} x={1.02} compass={right} wood={binnacleWood} metal={binnacleBrass} />
      <Dais />
      <primitive object={lantern.scene} position={[-2.75, 0, 0.9]} rotation-y={0.5} />
    </group>
  );
}
