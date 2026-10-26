"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import { shipPlace } from "../ship/Ship";

// A few herring gulls wheeling round the ship: soaring circles with bouts of flapping, banked into the turn.
// Three instanced draw calls in all (bodies, right wings, left wings); standard materials, so WarmUp precompiles them.

const COUNT = 7;
const SPEED = 9; // m/s, a gull's easy glide
/** Gull-sized: 1.3 m wingspan (drawn 1.5× so they read as birds, not specks, from the arrival framing). */
const HALF_SPAN = 0.65;
const SCALE = new Vector3(1.5, 1.5, 1.5);

/** One wing in bird space (forward +z, up +y), root at the origin, tip at +x; the tip feathers are dark. */
function wingGeometry() {
  // Root chord, a broad inner wing, then a swept, pointed outer wing.
  const outline = [
    [0, 0.14],
    [0.3, 0.12],
    [0.62, -0.02],
    [HALF_SPAN, -0.16],
    [0.42, -0.12],
    [0.2, -0.1],
    [0, -0.12],
  ];
  const tri = [0, 1, 6, 1, 5, 6, 1, 2, 5, 2, 4, 5, 2, 3, 4];
  const pos: number[] = [];
  const col: number[] = [];
  const grey = new Color("#cfd4d8");
  const black = new Color("#2a2a2a");
  for (const i of tri) {
    const [x, z] = outline[i];
    pos.push(x, 0, z);
    const c = grey.clone().lerp(black, Math.max(0, (x - 0.45) / 0.2));
    col.push(c.r, c.g, c.b);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

type Bird = {
  radius: number;
  height: number;
  centre: Vector3;
  dir: 1 | -1;
  phase: number;
  flapEvery: number;
};

function flock(): Bird[] {
  return Array.from({ length: COUNT }, (_, i) => {
    const radius = 14 + ((i * 29) % 30); // 14–43 m
    return {
      radius,
      // Tight circles stay high, clear of the masts; low birds circle wide of the ship.
      height: 18 + (45 - radius) * 0.55,
      centre: new Vector3(Math.sin(i * 2.4) * 8, 0, -6 + Math.cos(i * 2.4) * 10),
      dir: i % 3 === 0 ? -1 : 1,
      phase: i * 1.7,
      flapEvery: 6 + (i % 4) * 1.5,
    };
  });
}

const m = new Matrix4();
const body = new Matrix4();
const local = new Matrix4();
const q = new Quaternion();
const e = new Euler(0, 0, 0, "YXZ");
const p = new Vector3();
const MIRROR = new Matrix4().makeScale(-1, 1, 1);
const ROOT = new Matrix4().makeTranslation(0, 0.02, 0.02);

export function Birds() {
  const birds = useMemo(() => flock(), []);
  const wing = useMemo(() => wingGeometry(), []);
  const bodyGeo = useMemo(() => new SphereGeometry(0.1, 8, 6).scale(0.75, 0.7, 2.4), []);
  const bodies = useRef<InstancedMesh>(null);
  const rights = useRef<InstancedMesh>(null);
  const lefts = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    // Birds roam the whole sky: never cull on a bounding sphere computed from one moment's positions.
    for (const mesh of [bodies.current, rights.current, lefts.current]) if (mesh) mesh.frustumCulled = false;
  }, []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const [b, r, l] = [bodies.current, rights.current, lefts.current];
    if (!b || !r || !l) return;
    birds.forEach((bird, i) => {
      const radius = bird.radius + 3 * Math.sin(t * 0.13 + bird.phase);
      const angle = bird.phase + (bird.dir * SPEED * t) / bird.radius;
      // Circling the ship wherever she sails (her place on the route, ship/Ship.tsx).
      p.set(
        shipPlace.x + bird.centre.x + radius * Math.cos(angle),
        bird.height + 2 * Math.sin(t * 0.21 + bird.phase),
        shipPlace.z + bird.centre.z + radius * Math.sin(angle),
      );
      // Heading along the circle; bank into the turn (tan φ = v² / (r g)).
      const heading = Math.atan2(-Math.sin(angle) * bird.dir, Math.cos(angle) * bird.dir);
      const bank = Math.atan((SPEED * SPEED) / (radius * 9.81));
      e.set(-0.05, heading, bird.dir * bank);
      body.compose(p, q.setFromEuler(e), SCALE);
      b.setMatrixAt(i, body);
      // Bouts of flapping (~2 s at 3 Hz) between long glides on slightly raised wings.
      const cycle = (t + bird.phase * 3) % bird.flapEvery;
      const flapping = Math.min(1, Math.max(0, Math.min(cycle, 2.2 - cycle) * 3));
      const lift = 0.12 + flapping * 0.55 * Math.sin(t * 2 * Math.PI * 3 + bird.phase);
      local.makeRotationZ(lift);
      r.setMatrixAt(i, m.multiplyMatrices(body, ROOT).multiply(local));
      l.setMatrixAt(i, m.multiplyMatrices(body, ROOT).multiply(MIRROR).multiply(local));
    });
    b.instanceMatrix.needsUpdate = r.instanceMatrix.needsUpdate = l.instanceMatrix.needsUpdate = true;
  });

  return (
    <group name="Birds">
      <instancedMesh ref={bodies} args={[bodyGeo, undefined, COUNT]}>
        <meshStandardMaterial color="#f3f3ef" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={rights} args={[wing, undefined, COUNT]}>
        <meshStandardMaterial vertexColors roughness={0.85} side={DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={lefts} args={[wing, undefined, COUNT]}>
        <meshStandardMaterial vertexColors roughness={0.85} side={DoubleSide} />
      </instancedMesh>
    </group>
  );
}
