import { MathUtils, Quaternion, Vector3 } from "three";
import { orbitAround } from "@/scene/controls";
import { ARRIVAL_CAMERA, HELM_CAMERA } from "./cameras";

// The Begin Voyage glide: straight from wherever the camera is to the helm, bending only as much as the ship needs.
//
//   1. Flight: one cubic Bézier from the start pose to the entry point E just outside the rail. Its first control
//      point continues the camera's current motion (a coasting orbit flows on), its last one lines the curve up with
//      the entry. If the curve would cut the ship (its bounds, from the voxelised model, plus a 2 m margin) the two
//      middle control points are pushed out sideways (or the curve lifted over, whichever bends it less) by the
//      smallest amount that clears it.
//   2. Entry: the widest corridor in the ship's geometry, from a max-clearance search over the voxelised model
//      (assets-src/scripts/ship-voxels.mjs): over the rail forward of the mizzen and its sail, aft above the wheel,
//      settling behind it. Mirrored for the port side; the side is the one the camera starts on.
//
// The pieces join with the same tangent and the whole path is sampled by arc length: C1, one even speed, no stage.
// Position, view, FOV and the hand-over to the ship all follow one eased progress.

/** Entry waypoints (starboard), rest-world metres, from the corridor search; HELM_CAMERA follows the last one. */
const ENTRY = [
  // E: outside the rail, where the flight hands over; on the radial line from the ship's middle through the next
  // waypoint, so the flight arrives heading straight in (it never edges further round the ship at the last moment).
  [9.49, 11.5, -7.84],
  [5.0, 9.8, -4.6],
  [2.4, 8.9, -5.3],
  [0.8, 7.9, -6.6],
  [0.3, 6.7, -8.2],
  [0.0, 5.75, -10.0],
];

/** The ship's bounds (voxelised model: hull, masts, yards, sails, rigging, bowsprit) plus a 2 m margin. */
export const KEEP_OUT = { x: 4.8 + 2, yTop: 28.4 + 2, zMin: -18.9 - 2, zMax: 20.9 + 2 };
const insideKeepOut = (p: Vector3) =>
  Math.abs(p.x) < KEEP_OUT.x && p.y < KEEP_OUT.yTop && p.z > KEEP_OUT.zMin && p.z < KEEP_OUT.zMax;

export type GlideStart = {
  /** Orbit offsets about the arrival framing (radians), as the camera shows them now. */
  az: number;
  el: number;
  /** Their rates (rad/s): an orbit still coasting hands its motion to the glide. */
  vAz: number;
  vEl: number;
};
export const AT_REST: GlideStart = { az: 0, el: 0, vAz: 0, vEl: 0 };

/** The start pose: the orbited camera and the aim point swung with it (as CameraRig draws them). */
export function startPose(from: GlideStart) {
  return {
    position: orbitAround(ARRIVAL_CAMERA.position, from.az, from.el, new Vector3()),
    target: orbitAround(ARRIVAL_CAMERA.target, from.az, 0, new Vector3()),
  };
}

const hermite = (p0: number, m0: number, p1: number, m1: number, u: number) => {
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
};
const bezier = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, u: number, out: Vector3) => {
  const v = 1 - u;
  return out
    .copy(a)
    .multiplyScalar(v * v * v)
    .addScaledVector(b, 3 * v * v * u)
    .addScaledVector(c, 3 * v * u * u)
    .addScaledVector(d, u * u * u);
};

const SAMPLES_FLIGHT = 240;
const SAMPLES_ENTRY = 50;
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(-1, 0, 0); // heading 0 looks along +z; tilting the view up turns about -x

export function glidePath(from: GlideStart) {
  const start = startPose(from);
  const side = start.position.x >= 0 ? 1 : -1;
  const pts = [...ENTRY.map(([x, y, z]) => new Vector3(x * side, y, z)), HELM_CAMERA.position.clone()];
  const dirs = pts.map((p, i) =>
    i === 0
      ? pts[1].clone().sub(p).normalize()
      : i === pts.length - 1
        ? p
            .clone()
            .sub(pts[i - 1])
            .normalize()
        : pts[i + 1]
            .clone()
            .sub(pts[i - 1])
            .normalize(),
  );
  const entry = pts[0];

  // The camera's velocity now (m/s), from the orbit's rates: a coasting orbit's motion continues into the flight.
  const ahead = startPose({ ...from, az: from.az + from.vAz * 1e-3, el: from.el + from.vEl * 1e-3 }).position;
  const v0 = ahead.sub(start.position).multiplyScalar(1e3);
  const speed0 = v0.length();

  // Flight control points: straight at the entry unless the camera is moving, then lined up with the entry tangent.
  const reach = start.position.distanceTo(entry) / 3;
  const c2Base = entry.clone().addScaledVector(dirs[0], -Math.min(reach, 8));
  const c1Base = start.position
    .clone()
    .addScaledVector(
      speed0 > 0.5 ? v0.clone().normalize() : c2Base.clone().sub(start.position).normalize(),
      reach,
    );
  const c1 = new Vector3();
  const c2 = new Vector3();
  const tmp = new Vector3();
  const shape = (sideways: number, lift: number) => {
    c1.copy(c1Base);
    c2.copy(c2Base);
    for (const c of [c1, c2]) {
      c.x += side * sideways;
      c.y += lift;
    }
  };
  const clears = () => {
    for (let i = 1; i < SAMPLES_FLIGHT; i++)
      if (insideKeepOut(bezier(start.position, c1, c2, entry, i / SAMPLES_FLIGHT, tmp))) return false;
    return true;
  };
  // The least bend that clears the ship: sideways first (it bends less than climbing over the masts), else a lift.
  let bend = { sideways: 0, lift: 0 };
  search: for (let amount = 0; amount <= 40; amount += 0.5)
    for (const b of [
      { sideways: amount, lift: 0 },
      { sideways: 0, lift: amount },
    ]) {
      shape(b.sideways, b.lift);
      if (clears()) {
        bend = b;
        break search;
      }
    }
  shape(bend.sideways, bend.lift);

  const evalAt = (piece: number, u: number, out: Vector3) => {
    if (piece === 0) return bezier(start.position, c1, c2, entry, u, out);
    const i = piece - 1;
    const a = pts[i];
    const b = pts[i + 1];
    const len = a.distanceTo(b);
    return out.set(
      hermite(a.x, dirs[i].x * len, b.x, dirs[i + 1].x * len, u),
      hermite(a.y, dirs[i].y * len, b.y, dirs[i + 1].y * len, u),
      hermite(a.z, dirs[i].z * len, b.z, dirs[i + 1].z * len, u),
    );
  };
  // A table of (piece, u) against distance travelled, for sampling by arc length.
  const table: { piece: number; u: number; dist: number }[] = [];
  const prev = new Vector3();
  const cur = new Vector3();
  let dist = 0;
  for (let piece = 0; piece < pts.length; piece++) {
    const n = piece === 0 ? SAMPLES_FLIGHT : SAMPLES_ENTRY;
    for (let i = piece === 0 ? 0 : 1; i <= n; i++) {
      evalAt(piece, i / n, cur);
      if (table.length) dist += cur.distanceTo(prev);
      table.push({ piece, u: i / n, dist });
      prev.copy(cur);
    }
  }
  const length = dist;
  const entryAt = table[SAMPLES_FLIGHT].dist / length;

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
    const t = (target - a.dist) / Math.max(1e-9, b.dist - a.dist);
    return a.piece === b.piece
      ? evalAt(a.piece, MathUtils.lerp(a.u, b.u, t), out)
      : evalAt(b.piece, b.u * t, out);
  };

  // View: from looking at the ship to the helm view, on the same progress. A slerp of the heading (about the vertical)
  // times the pitch: the camera never rolls and cannot flip through the vertical. The heading turns the way that faces
  // the ship mid-flight (towards the centreline from the side the camera flies down), so from the bow the 180° turn
  // happens across the flight, not as a spin at the end.
  const startDir = start.target.clone().sub(start.position).normalize();
  const helmDir = HELM_CAMERA.target.clone().sub(HELM_CAMERA.position).normalize();
  const heading = (d: Vector3) => Math.atan2(d.x, d.z);
  const pitch = (d: Vector3) => Math.asin(MathUtils.clamp(d.y, -1, 1));
  const h0 = heading(startDir);
  let turn = Math.atan2(Math.sin(heading(helmDir) - h0), Math.cos(heading(helmDir) - h0));
  // Halfway through a long turn the camera should face the centreline (x towards -side): else go the other way.
  if (Math.abs(turn) > (2 * Math.PI) / 3 && Math.sin(h0 + turn / 2) * side > 0)
    turn -= Math.sign(turn) * 2 * Math.PI;
  const pitch0 = pitch(startDir);
  const pitch1 = pitch(helmDir);
  const yaw = new Quaternion();
  const tilt = new Quaternion();
  // On the way the view leans towards the ship: the wanted heading and pitch are pulled towards the ship's aim point
  // early on and follow the scheduled turn above later (fully by 85% of the way). That track is then smoothed (a Gaussian
  // over progress, ends pinned exactly), so the turn is spread evenly instead of bunching where the camera passes
  // the ship. The view is rebuilt as heading × pitch quaternions: no roll.
  // How far the view leans towards the ship early on (0 = pure scheduled turn). More bunches the bow starts' 150°
  // turn into the second half: 0.25 already exceeds 60°/s there.
  const SHIP_TRACK = 0.2;
  const N = 200;
  const scheduledHeading = (w: number) => h0 + turn * w;
  const track = Array.from({ length: N + 1 }, (_, i) => {
    const w = i / N;
    const toShip = start.target.clone().sub(point(w, new Vector3())).normalize();
    const hs =
      scheduledHeading(w) +
      Math.atan2(
        Math.sin(heading(toShip) - scheduledHeading(w)),
        Math.cos(heading(toShip) - scheduledHeading(w)),
      );
    const g = 1 - SHIP_TRACK * (1 - MathUtils.smoothstep(w, 0, 0.85));
    return {
      h: MathUtils.lerp(hs, scheduledHeading(w), g),
      p: MathUtils.lerp(pitch(toShip), MathUtils.lerp(pitch0, pitch1, w), g),
    };
  });
  const SIGMA = 0.1 * N;
  const smooth = (key: "h" | "p") => {
    const out = track.map((_, i) => {
      let sum = 0;
      let wsum = 0;
      for (let k = -3 * SIGMA; k <= 3 * SIGMA; k++) {
        // Reflect about the ends (odd reflection keeps the slope), so the blur does not drag the ends inwards.
        const j = i + k;
        let v: number;
        if (j < 0) v = 2 * track[0][key] - track[-j][key];
        else if (j > N) v = 2 * track[N][key] - track[2 * N - j][key];
        else v = track[j][key];
        const wt = Math.exp(-(k * k) / (2 * SIGMA * SIGMA));
        sum += v * wt;
        wsum += wt;
      }
      return sum / wsum;
    });
    // Pin the ends exactly (start view, helm view) with a linear correction.
    const e0 = out[0] - track[0][key];
    const e1 = out[N] - track[N][key];
    return out.map((v, i) => v - MathUtils.lerp(e0, e1, i / N));
  };
  const hs = smooth("h");
  const ps = smooth("p");
  const view = (f: number, out: Vector3) => {
    const x = MathUtils.clamp(f, 0, 1) * N;
    const i = Math.min(N - 1, Math.floor(x));
    const t = x - i;
    yaw.setFromAxisAngle(UP, MathUtils.lerp(hs[i], hs[i + 1], t));
    tilt.setFromAxisAngle(RIGHT, MathUtils.lerp(ps[i], ps[i + 1], t));
    return out.set(0, 0, 1).applyQuaternion(tilt).applyQuaternion(yaw);
  };

  return {
    length,
    /** Fraction of the length where the entry over the rail begins. */
    entry: entryAt,
    side,
    /** How far the flight was bent to clear the ship (m). */
    bend,
    /** Start speed (m/s) handed over from a coasting orbit. */
    speed0,
    start,
    point,
    view,
  };
}

/** Grows with the distance: 3.5 s for the shortest flights up to 5 s for the longest. */
export function glideDuration(length: number) {
  return MathUtils.clamp(3.5 + (1.5 * (length - 45)) / 35, 3.5, 5);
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
