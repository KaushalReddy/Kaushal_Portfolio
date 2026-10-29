"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  PlaneGeometry,
  SphereGeometry,
  type Group,
} from "three";
import { journey } from "@/content/journey";
import type { JourneyEntry } from "@/content/types";
import { MARKER_SIDE, MILESTONES, routePose } from "@/experience/route";
import { useExp } from "@/experience/store";

// The learning journey's markers (docs/PLAN.md Phase 5), one per entry in content/journey.ts, each beside the route
// where route.ts spaces it: a lighthouse for education, a flag buoy for a hackathon, a bell buoy with a gold pennant
// for an achievement, a beacon for growth, and a captain's pennant on top when the entry's role is a confirmed
// team lead. Built from a few shared primitives and materials (no new assets); always mounted, so WarmUp precompiles
// them. The buoys ride a gentle swell; the lighthouses stand on rock. The open milestone's lamp glows brighter.

const mat = (color: string, extra: MeshStandardMaterialParameters = {}) =>
  new MeshStandardMaterial({ color, roughness: 0.7, ...extra });
const M = {
  white: mat("#EDE8DC"),
  red: mat("#B23A2E"),
  rock: mat("#55534F", { roughness: 0.95 }),
  dark: mat("#2B2F33", { roughness: 0.6, metalness: 0.3 }),
  brass: mat("#C9A15A", { roughness: 0.35, metalness: 0.85 }),
  cyan: mat("#27B7C5", { side: DoubleSide }),
  gold: mat("#D8BC87", { side: DoubleSide }),
  lamp: mat("#FFE7A8", { emissive: "#FFC861", emissiveIntensity: 0.6 }),
};
const G = {
  rock: new DodecahedronGeometry(7, 0),
  tower: new CylinderGeometry(2.1, 3.2, 14, 16),
  band: new CylinderGeometry(2.62, 2.78, 2, 16),
  gallery: new CylinderGeometry(3, 3, 0.5, 16),
  lantern: new CylinderGeometry(1.6, 1.6, 2.2, 12),
  roof: new ConeGeometry(2.1, 2, 12),
  buoy: new CylinderGeometry(1.6, 1.9, 3.2, 14),
  pole: new CylinderGeometry(0.12, 0.12, 7, 6),
  flag: new PlaneGeometry(2.8, 1.7),
  pennant: new ConeGeometry(0.9, 3.2, 3),
  bell: new ConeGeometry(1, 1.4, 12, 1, true),
  strut: new CylinderGeometry(0.1, 0.1, 3.6, 5),
  light: new SphereGeometry(0.7, 12, 8),
};

/** Kind → model (local metres, waterline at y = 0); `lamp` is the part that glows when the milestone is open. */
function Model({ entry, lamp }: { entry: JourneyEntry; lamp: MeshStandardMaterial }) {
  const lead = entry.role === "team-lead";
  const pennant = (y: number, material: MeshStandardMaterial) => (
    <mesh
      geometry={G.pennant}
      material={material}
      position={[1.4, y, 0]}
      rotation={[0, 0, -Math.PI / 2]}
      scale={[0.7, 1, 0.15]}
    />
  );
  if (entry.kind === "education")
    return (
      <>
        <mesh geometry={G.rock} material={M.rock} position-y={-2.5} scale={[1, 0.45, 1]} />
        <mesh geometry={G.tower} material={M.white} position-y={7} />
        <mesh geometry={G.band} material={M.red} position-y={5} />
        <mesh geometry={G.band} material={M.red} position-y={10} />
        <mesh geometry={G.gallery} material={M.dark} position-y={14.2} />
        <mesh geometry={G.lantern} material={lamp} position-y={15.5} />
        <mesh geometry={G.roof} material={M.red} position-y={17.6} />
        {lead && pennant(18.8, M.gold)}
      </>
    );
  const top = 1.6 + 7;
  return (
    <>
      <mesh geometry={G.buoy} material={entry.kind === "achievement" ? M.gold : M.red} position-y={0.4} />
      <mesh geometry={G.pole} material={M.dark} position-y={1.6 + 3.5} />
      {entry.kind === "hackathon" && (
        <mesh geometry={G.flag} material={M.cyan} position={[1.4, top - 1, 0]} userData={{ flag: true }} />
      )}
      {entry.kind === "achievement" && (
        <>
          {[0, 1, 2, 3].map((i) => (
            <mesh
              key={i}
              geometry={G.strut}
              material={M.dark}
              position={[Math.cos((i * Math.PI) / 2) * 0.9, 3.6, Math.sin((i * Math.PI) / 2) * 0.9]}
            />
          ))}
          <mesh geometry={G.bell} material={M.brass} position-y={4.4} />
          {pennant(top - 0.8, M.gold)}
        </>
      )}
      <mesh geometry={G.light} material={lamp} position-y={top} />
      {lead && pennant(top - 2.2, M.cyan)}
    </>
  );
}

export function Markers() {
  const groups = useRef<(Group | null)[]>([]);
  // One lamp material per marker, so the open one can glow on its own.
  const lamps = useMemo(() => journey.map(() => M.lamp.clone()), []);
  const places = useMemo(
    () =>
      MILESTONES.map((m) => {
        const p = routePose(m.u, undefined, -MARKER_SIDE); // to port of the route
        return { ...p, floats: m.kind !== "education" };
      }),
    [],
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const state = useExp.getState().state;
    const open = state.name === "voyage" ? state.milestone : undefined;
    groups.current.forEach((g, i) => {
      if (!g) return;
      const place = places[i];
      // Buoys ride a gentle swell, each on its own phase; rock stands still.
      if (place.floats) {
        g.position.y = 0.35 * Math.sin(t * 0.9 + i * 1.7);
        g.rotation.x = 0.06 * Math.sin(t * 0.8 + i);
        g.rotation.z = 0.08 * Math.sin(t * 0.65 + i * 2.1);
        g.traverse((o) => {
          if (o.userData.flag) o.rotation.y = 0.25 * Math.sin(t * 2.2 + i);
        });
      }
      const lamp = lamps[i];
      const target = journey[i].id === open ? 2.2 + 0.5 * Math.sin(t * 2.4) : 0.6;
      lamp.emissiveIntensity += (target - lamp.emissiveIntensity) * 0.08;
    });
  });

  return (
    <>
      {journey.map((entry, i) => (
        <group
          key={entry.id}
          ref={(g) => void (groups.current[i] = g)}
          position={[places[i].x, 0, places[i].z]}
          rotation-y={places[i].yaw}
          scale={1.3}
        >
          <Model entry={entry} lamp={lamps[i]} />
        </group>
      ))}
    </>
  );
}
