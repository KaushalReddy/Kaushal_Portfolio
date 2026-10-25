import { MathUtils, Quaternion, Vector3 } from "three";
import { fromPivot, orbitAim, orbitAround } from "@/scene/controls";
import { ARRIVAL_CAMERA, HELM_CAMERA } from "./cameras";
import deck from "./shipDeck.json";

// The Begin Voyage glide (owner, 2026-10-22): from wherever the camera is, a straight 3D line to the helm. It goes
// round nothing: what it passes through (sails, rigging, masts, rails, bulwarks, castle walls, the helm) dissolves
// round the camera (scene/ship/dissolve.ts). The one exception: it never goes into the hull (below the hull top:
// decks, bulwarks, the stern castle; shipDeck.json, from the model by assets-src/scripts/ship-deck.mjs). Where the line
// would, it comes in from above instead: one smooth arc rising gently from the start, level over that stretch (from
// astern, the stern castle), then down onto the helm. Sampled at constant speed along it; position, view, FOV, the dissolve and the
// hand-over to the ship follow one eased progress.

export type GlideStart = {
  /** Orbit offsets about the arrival framing (radians), as the camera shows them now. */
  az: number;
  el: number;
  /** Their rates (rad/s): an orbit still coasting hands its speed to the glide. */
  vAz: number;
  vEl: number;
  /** How far out the orbit sat for framing (controls.ts orbitFit); 1 when absent. */
  fit?: number;
};
export const AT_REST: GlideStart = { az: 0, el: 0, vAz: 0, vEl: 0 };

/** The start pose: the orbited camera and the aim point swung with it (as CameraRig draws them). */
export function startPose(from: GlideStart) {
  return {
    position: fromPivot(orbitAround(ARRIVAL_CAMERA.position, from.az, from.el, new Vector3()), from.fit ?? 1),
    target: orbitAround(
      orbitAim(ARRIVAL_CAMERA.target, from.fit ?? 1, new Vector3()),
      from.az,
      0,
      new Vector3(),
    ),
  };
}

/** Top of the ship's solid surfaces in the column under (x, z), rest-world metres; -Infinity off the ship. */
export function deckHeight(x: number, z: number) {
  const i = Math.floor((x - deck.origin[0]) / deck.cell);
  const k = Math.floor((z - deck.origin[1]) / deck.cell);
  if (i < 0 || k < 0 || i >= deck.dims[0] || k >= deck.dims[1]) return -Infinity;
  const h = deck.heights[i + deck.dims[0] * k];
  return h < -50 ? -Infinity : h;
}

/** Height kept above the floor (the camera's near plane is 0.5 m). */
const CLEAR = 0.6;
/** The view never looks further down than this once under way (the horizon stays in frame). */
const PITCH_CAP = (-20 * Math.PI) / 180;
const MAX_RATE = (60 * Math.PI) / 180; // view rad/s at the ease's peak speed (1.5× the mean)
const N = 400;
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(-1, 0, 0); // heading 0 looks along +z; tilting the view up turns about -x

/** The floor: the highest hull top within ±0.5 m (the camera's frustum near the plane). */
export function floorAt(x: number, z: number) {
  let h = -Infinity;
  for (const dx of [-deck.cell, 0, deck.cell])
    for (const dz of [-deck.cell, 0, deck.cell]) h = Math.max(h, deckHeight(x + dx, z + dz));
  return h;
}

/** Gaussian blur over samples, odd-reflected at the ends (keeps the slope there), ends pinned exactly. */
function smooth(v: number[], sigma: number) {
  const n = v.length - 1;
  const out = v.map((_, i) => {
    let sum = 0;
    let wsum = 0;
    for (let k = -Math.ceil(3 * sigma); k <= 3 * sigma; k++) {
      const j = i + k;
      const x = j < 0 ? 2 * v[0] - v[Math.min(n, -j)] : j > n ? 2 * v[n] - v[Math.max(0, 2 * n - j)] : v[j];
      const w = Math.exp(-(k * k) / (2 * sigma * sigma));
      sum += x * w;
      wsum += w;
    }
    return sum / wsum;
  });
  const e0 = out[0] - v[0];
  const e1 = out[n] - v[n];
  return out.map((x, i) => x - MathUtils.lerp(e0, e1, i / n));
}

export function glidePath(from: GlideStart) {
  const start = startPose(from);
  const S = start.position;
  const H = HELM_CAMERA.position;
  const side = S.x >= 0 ? 1 : -1;

  // View: from looking at the ship to the helm view, on the same progress. A slerp of the heading (about the vertical)
  // times the pitch: the camera never rolls and cannot flip through the vertical. A long turn (from the bow) goes the
  // way that faces the centreline halfway, spread over the whole flight.
  const startDir = start.target.clone().sub(S).normalize();
  const helmDir = HELM_CAMERA.target.clone().sub(H).normalize();
  const heading = (d: Vector3) => Math.atan2(d.x, d.z);
  const pitch = (d: Vector3) => Math.asin(MathUtils.clamp(d.y, -1, 1));
  const h0 = heading(startDir);
  let turn = Math.atan2(Math.sin(heading(helmDir) - h0), Math.cos(heading(helmDir) - h0));
  if (Math.abs(turn) > (2 * Math.PI) / 3 && Math.sin(h0 + turn / 2) * side > 0)
    turn -= Math.sign(turn) * 2 * Math.PI;
  const pitch0 = pitch(startDir);
  const pitch1 = pitch(helmDir);
  // The straight line, raised by one smooth arc only where it would pass below the hull top (+ the near plane).
  const line = (s: number, out: Vector3) => out.lerpVectors(S, H, s);
  const probe = new Vector3();
  const need = Array.from({ length: N + 1 }, (_, i) => {
    line(i / N, probe);
    return Math.max(0, floorAt(probe.x, probe.z) + CLEAR - probe.y);
  });
  const first = need.findIndex((v) => v > 0);
  let lift: (s: number) => number = () => 0;
  let arc = 0;
  if (first > 0) {
    // One arc, approached from above: a gentle rise from the start to the needed height, level over the highest need
    // (from astern, the stern castle), then down onto the helm (a cosine: the gentlest curve into that short drop).
    // C1, zero slope at the start, the top and the helm.
    const last = need.findLastIndex((v) => v > 0);
    arc = Math.max(...need);
    const peak = need.indexOf(arc);
    const up = (s: number, r: number) => MathUtils.smoothstep(s, 0, r);
    const down = (s: number, f: number) => (s <= f ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (s - f)) / (1 - f)));
    const clears = (shape: (s: number) => number, from: number, to: number) => {
      for (let i = from; i <= to; i++) if (arc * shape(i / N) < need[i] - 1e-9) return false;
      return true;
    };
    // The longest rise (ending as late as it can) and the longest drop (starting as early as it can) that still clear
    // every low point: the longer each is, the gentler it bends.
    let rise = peak;
    while (rise > first && !clears((s) => up(s, rise / N), first, peak)) rise--;
    let fall = last;
    while (fall > peak && clears((s) => down(s, (fall - 1) / N), peak, last)) fall--;
    lift = (s) => arc * (s < rise / N ? up(s, rise / N) : down(s, fall / N));
  }
  const curve = (s: number, out: Vector3) => {
    line(s, out);
    out.y += lift(s);
    return out;
  };

  // Arc-length table: s at every distance travelled.
  const table: { s: number; dist: number }[] = [];
  const prev = new Vector3();
  const cur = new Vector3();
  let dist = 0;
  for (let i = 0; i <= 4 * N; i++) {
    curve(i / (4 * N), cur);
    if (i) dist += cur.distanceTo(prev);
    table.push({ s: i / (4 * N), dist });
    prev.copy(cur);
  }
  const length = dist;
  const point = (f: number, out: Vector3) => {
    const target = MathUtils.clamp(f, 0, 1) * length;
    let lo = 0;
    let hi = table.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (table[mid].dist < target) lo = mid;
      else hi = mid;
    }
    const a = table[lo];
    const b = table[hi];
    return curve(MathUtils.lerp(a.s, b.s, (target - a.dist) / Math.max(1e-9, b.dist - a.dist)), out);
  };

  // The camera's velocity now (m/s) from the orbit's rates; its component along the line carries on (a straight line
  // cannot carry the sideways part, so that eases out with the orbit's stop).
  const ahead = startPose({ ...from, az: from.az + from.vAz * 1e-3, el: from.el + from.vEl * 1e-3 }).position;
  const v0 = ahead.sub(S).multiplyScalar(1e3);
  const tangent0 = curve(1 / (4 * N), new Vector3())
    .sub(S)
    .normalize();
  const speed0 = Math.max(0, v0.dot(tangent0));

  // Early on the view leans a little towards the ship's aim point; by 85% it follows the turn, spread over the whole
  // flight. Once under way it never looks more than 20° down (from a high start it eases up to that over the first
  // 15%). Smoothed (σ = 10% of the flight).
  const SHIP_TRACK = 0.2;
  const V = 200;
  const p = new Vector3();
  const wrapTo = (a: number, ref: number) => ref + Math.atan2(Math.sin(a - ref), Math.cos(a - ref));
  const track = Array.from({ length: V + 1 }, (_, i) => {
    const w = i / V;
    const toShip = start.target.clone().sub(point(w, p)).normalize();
    const g = 1 - SHIP_TRACK * (1 - MathUtils.smoothstep(w, 0, 0.85));
    const hw = h0 + turn * w;
    const lowest = MathUtils.lerp(Math.min(pitch0, PITCH_CAP), PITCH_CAP, MathUtils.smoothstep(w, 0, 0.15));
    return {
      h: MathUtils.lerp(wrapTo(heading(toShip), hw), hw, g),
      p: Math.max(lowest, MathUtils.lerp(pitch(toShip), MathUtils.lerp(pitch0, pitch1, w), g)),
    };
  });
  const hs = smooth(
    track.map((t) => t.h),
    0.1 * V,
  );
  const ps = smooth(
    track.map((t) => t.p),
    0.1 * V,
  );
  const yaw = new Quaternion();
  const tilt = new Quaternion();
  const view = (f: number, out: Vector3) => {
    const x = MathUtils.clamp(f, 0, 1) * V;
    const i = Math.min(V - 1, Math.floor(x));
    const t = x - i;
    yaw.setFromAxisAngle(UP, MathUtils.lerp(hs[i], hs[i + 1], t));
    tilt.setFromAxisAngle(RIGHT, MathUtils.lerp(ps[i], ps[i + 1], t));
    return out.set(0, 0, 1).applyQuaternion(tilt).applyQuaternion(yaw);
  };

  // Grows gently with distance (3.5 s at 40 m, 5 s from 70 m), and long enough that the view turns no faster than
  // MAX_RATE (a bow start's ~180° turn), within 5 s.
  let steepest = 0; // rad per unit progress
  const va = new Vector3();
  const vb = new Vector3();
  for (let i = 1; i <= V; i++)
    steepest = Math.max(steepest, view(i / V, va).angleTo(view((i - 1) / V, vb)) * V);
  const duration = Math.min(
    5,
    Math.max(MathUtils.clamp(3.5 + (1.5 * (length - 40)) / 30, 3.5, 5), (1.5 * steepest) / MAX_RATE),
  );

  /** Camera-proximity dissolve strength (0–1): in over the first 8%, out over the last 2.2 m to the eye. */
  const dissolve = (f: number) =>
    f >= 1 ? 0 : MathUtils.smoothstep(f, 0, 0.08) * MathUtils.smoothstep(point(f, p).distanceTo(H), 0, 2.2);

  return {
    length,
    duration,
    /** Start speed (m/s) handed over from a coasting orbit. */
    speed0,
    start,
    /** Height of the arc over the hull top (m; 0 = perfectly straight), for the report. */
    arc,
    point,
    view,
    dissolve,
  };
}

/**
 * The one ease: smoothstep, but starting at `k0` (normalised start speed) so a coasting orbit flows on without a
 * jolt. Monotonic for k0 ≤ 3.
 */
export function glideEase(k0: number) {
  const k = MathUtils.clamp(k0, 0, 2.5);
  return (t: number) => {
    const t2 = t * t;
    return 3 * t2 - 2 * t2 * t + k * (t2 * t - 2 * t2 + t);
  };
}
