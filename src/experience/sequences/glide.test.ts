import { Vector3 } from "three";
import { describe, expect, test } from "vitest";
import { ARRIVAL_ELEVATION, ORBIT_LIMITS, ORBIT_PIVOT, wrap } from "@/scene/controls";
import { HELM_CAMERA } from "./cameras";
import { glideDuration, glideEase, glidePath, type GlideStart } from "./glide";
import voxels from "./shipVoxels.json";

const DEG = Math.PI / 180;

// Clearance from the voxelised ship (every mesh: hull, masts, yards, sails, rigging; assets-src/scripts/ship-voxels.mjs):
// a 26-neighbour chamfer distance field over the occupied 0.5 m cells, padded 10 m round the model.
const field = (() => {
  const c = voxels.cell;
  const PAD = 20;
  const D = voxels.dims.map((d) => d + 2 * PAD);
  const O = voxels.origin.map((o) => o - PAD * c);
  const bits = Buffer.from(voxels.bits, "base64");
  const dist = new Float32Array(D[0] * D[1] * D[2]).fill(Infinity);
  const id = (i: number, j: number, k: number) => i + D[0] * (j + D[1] * k);
  let frontier: number[] = [];
  for (let k = 0; k < voxels.dims[2]; k++)
    for (let j = 0; j < voxels.dims[1]; j++)
      for (let i = 0; i < voxels.dims[0]; i++) {
        const n = i + voxels.dims[0] * (j + voxels.dims[1] * k);
        if ((bits[n >> 3] >> (n & 7)) & 1) frontier.push(id(i + PAD, j + PAD, k + PAD));
      }
  for (const n of frontier) dist[n] = 0;
  const nb: [number, number, number, number][] = [];
  for (const a of [-1, 0, 1])
    for (const b of [-1, 0, 1])
      for (const d of [-1, 0, 1]) if (a || b || d) nb.push([a, b, d, Math.hypot(a, b, d) * c]);
  while (frontier.length) {
    const next: number[] = [];
    for (const m of frontier) {
      const i = m % D[0],
        j = Math.floor(m / D[0]) % D[1],
        k = Math.floor(m / (D[0] * D[1]));
      for (const [a, b, d, w] of nb) {
        const ii = i + a,
          jj = j + b,
          kk = k + d;
        if (ii < 0 || jj < 0 || kk < 0 || ii >= D[0] || jj >= D[1] || kk >= D[2]) continue;
        const n = id(ii, jj, kk);
        if (dist[m] + w < dist[n] - 1e-6) {
          dist[n] = dist[m] + w;
          next.push(n);
        }
      }
    }
    frontier = next;
  }
  // Conservative: the distance from the cell's centre, less half a cell diagonal; outside the padded grid ≥ 10 m.
  return (p: Vector3) => {
    const ijk = [p.x, p.y, p.z].map((x, a) => Math.floor((x - O[a]) / c));
    if (ijk.some((v, a) => v < 0 || v >= D[a])) return PAD * c;
    return dist[id(ijk[0], ijk[1], ijk[2])] - (c * Math.sqrt(3)) / 2;
  };
})();

// Start azimuths every 15° round the orbit (offsets from the default view) × three elevations (5°, the default 13°, 40°).
const ELEVATIONS = [ORBIT_LIMITS.minElevation, ARRIVAL_ELEVATION, ORBIT_LIMITS.maxElevation];
const STARTS: (GlideStart & { name: string })[] = [];
for (let deg = 0; deg < 360; deg += 15)
  for (const e of ELEVATIONS)
    STARTS.push({
      name: `orbit ${deg}° el ${(e / DEG).toFixed(0)}°`,
      az: wrap(deg * DEG),
      el: e - ARRIVAL_ELEVATION,
      vAz: 0,
      vEl: 0,
    });

/** The glide as the timeline plays it: 60 fps samples of position and view. */
function play(start: GlideStart) {
  const path = glidePath(start);
  const duration = glideDuration(path.length);
  const ease = glideEase((path.speed0 * duration) / path.length);
  const frames = Math.round(duration * 60);
  return {
    path,
    duration,
    samples: Array.from({ length: frames + 1 }, (_, i) => {
      const p = ease(i / frames);
      return { p, position: path.point(p, new Vector3()), view: path.view(p, new Vector3()) };
    }),
  };
}
const runs = STARTS.map((s) => ({ start: s, ...play(s) }));
const HELM = HELM_CAMERA.position;
const HELM_VIEW = HELM_CAMERA.target.clone().sub(HELM).normalize();
/** Plan-view bearing of a point round the ship's middle (the orbit pivot). */
const shipBearing = (p: Vector3) => Math.atan2(p.x - ORBIT_PIVOT.x, p.z - ORBIT_PIVOT.z);
/** Plan-view distance from the straight line start → helm. */
const offLine = (p: Vector3, a: Vector3) => {
  const dx = HELM.x - a.x;
  const dz = HELM.z - a.z;
  return Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) / Math.hypot(dx, dz);
};

describe.each(runs)("glide from $start.name", ({ path, duration, samples }) => {
  const flight = samples.filter((s) => s.p <= path.entry);

  test("starts exactly at the start pose and view, ends exactly at the helm", () => {
    const startDir = path.start.target.clone().sub(path.start.position).normalize();
    expect(samples[0].position.distanceTo(path.start.position)).toBeLessThan(1e-6);
    expect(samples[0].view.angleTo(startDir)).toBeLessThan(1e-6);
    expect(samples.at(-1)!.position.distanceTo(HELM)).toBeLessThan(1e-6);
    expect(samples.at(-1)!.view.angleTo(HELM_VIEW)).toBeLessThan(1e-6);
  });

  test("goes towards the helm, never round the ship (plan view)", () => {
    // Bearing round the ship's middle: the flight stays between the start's bearing and the entry's (the short way,
    // ±2°), so it never sweeps further round than it must to reach the entry over the rail.
    const b0 = shipBearing(path.start.position);
    const bE = wrap(shipBearing(flight.at(-1)!.position) - b0);
    const [lo, hi] = [Math.min(0, bE) - 2 * DEG, Math.max(0, bE) + 2 * DEG];
    for (const s of flight) {
      const d = wrap(shipBearing(s.position) - b0);
      expect(d).toBeGreaterThanOrEqual(lo);
      expect(d).toBeLessThanOrEqual(hi);
    }
  });

  test("keeps clear of the whole ship: 2 m until the entry, 0.3 m in it until the eye's nook", () => {
    let flying = Infinity;
    let entering = Infinity;
    for (const s of samples) {
      const c = field(s.position);
      if (s.p <= path.entry) flying = Math.min(flying, c);
      else if (s.position.distanceTo(HELM) > 0.6) entering = Math.min(entering, c);
    }
    expect(flying).toBeGreaterThan(2);
    expect(entering).toBeGreaterThan(0.3);
    expect(Math.min(...samples.map((s) => s.position.y))).toBeGreaterThan(3); // above the crests
  });

  test("moves without jumps or speed spikes", () => {
    const speeds = samples.slice(1).map((s, i) => s.position.distanceTo(samples[i].position) * 60);
    // Smoothstep timing: peak speed 1.5 L/T, peak acceleration 6 L/T²; anything above (with slack) is a spike.
    expect(Math.max(...speeds)).toBeLessThan(((1.5 * path.length) / duration) * 1.1);
    const accel = speeds.slice(1).map((v, i) => Math.abs(v - speeds[i]) * 60);
    expect(Math.max(...accel)).toBeLessThan(((6 * path.length) / duration ** 2) * 1.25);
  });

  test("the view turns smoothly (≤ 60°/s) and never nears the vertical (no flip, no roll)", () => {
    const rates = samples.slice(1).map((s, i) => (s.view.angleTo(samples[i].view) * 60) / DEG);
    expect(Math.max(...rates)).toBeLessThan(60);
    // Heading × pitch: no roll by construction; and well away from the vertical, CameraRig's lookAt cannot flip.
    for (const s of samples) expect(Math.abs(s.view.y)).toBeLessThan(Math.sin(65 * DEG));
  });
});

test("report: duration, bend and max sideways deviation from the straight line, per start", () => {
  const rows = runs.map(({ start, path, duration, samples }) => {
    const flight = samples.filter((s) => s.p <= path.entry);
    const dev = Math.max(...flight.map((s) => offLine(s.position, path.start.position)));
    return `${start.name.padEnd(18)} ${duration.toFixed(2)} s  ${path.length.toFixed(0).padStart(3)} m  side ${path.side > 0 ? "stbd" : "port"}  bend ${path.bend.sideways ? `${path.bend.sideways} m out` : path.bend.lift ? `${path.bend.lift} m up` : "none"}  max off-line ${dev.toFixed(1)} m`;
  });
  console.info(rows.join("\n"));
  for (const { duration } of runs) {
    expect(duration).toBeGreaterThanOrEqual(3.5);
    expect(duration).toBeLessThanOrEqual(5);
  }
});

test("a coasting orbit hands its speed and direction to the glide (no jolt)", () => {
  const start: GlideStart = { az: 0.3, el: 0, vAz: 0.4, vEl: 0 };
  const { samples, path } = play(start);
  const v = samples[1].position.clone().sub(samples[0].position).multiplyScalar(60);
  const ahead = glidePath({ ...start, az: start.az + 0.4 / 1000, vAz: 0 }).start.position;
  const orbitVelocity = ahead.sub(path.start.position).multiplyScalar(1000);
  expect(v.length()).toBeGreaterThan(orbitVelocity.length() * 0.85);
  expect(v.length()).toBeLessThan(orbitVelocity.length() * 1.15);
  expect(v.angleTo(orbitVelocity)).toBeLessThan(10 * DEG);
});
