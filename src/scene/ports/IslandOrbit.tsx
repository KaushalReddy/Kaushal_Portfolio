"use client";

import { useFrame } from "@react-three/fiber";
import { islandOrbit, stepOrbit } from "@/experience/islandOrbit";
import { useExp } from "@/experience/store";
import { rig } from "../CameraRig";
import { surface } from "./sampler";

// Applies the island orbit (experience/islandOrbit.ts) to the camera rig's world-fixed base layer each frame while an
// island is being explored. The camera alone: nothing here touches the ship.
/** States in which the visitor drives the orbit (the island, a district, a checkpoint). */
export const ORBITING = new Set(["island", "district", "checkpoint"]);
const pose = { position: rig.position, target: rig.target };

export function IslandOrbit() {
  useFrame((_, dt) => {
    if (!islandOrbit.active || !ORBITING.has(useExp.getState().state.name)) return;
    stepOrbit(dt, surface.at, pose); // writes rig.position / rig.target in place
  });
  return null;
}
