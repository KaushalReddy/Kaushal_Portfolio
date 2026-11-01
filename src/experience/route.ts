import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import type { Station } from "./machine";

// The voyage (docs/PLAN.md Phase 4): one smooth route over the open sea, from where the ship lies at arrival (the
// world origin, bow +z) through gentle bends, with the stations on it. Pure: no React, no GSAP; unit-tested.
// Progress along the route is `u` (0 … 1 of its length, by arc length), owned by GSAP through `voyage` below; the
// ship, the camera, the wake and the sound all derive from it.

/** Waypoints (world x, z in metres) of the route. Neutral placeholders for the later stations' scenery. */
const WAYPOINTS: readonly [number, number][] = [
  [0, 0], // skills: where the ship lies at arrival, the tech constellation round its mast
  [0, 70],
  [-30, 170],
  [-95, 265], // journey: the ship cruises on from here while the achievements play …
  [-150, 360],
  [-170, 470],
  [-140, 580],
  [-80, 680],
  [-40, 790], // … to here (JOURNEY_END)
  [-60, 900],
  [-20, 1010], // projects (Phase 6 adds the ports here)
  [60, 1110],
  [140, 1220], // contact (Phase 6 adds the horizon here)
];

/** Each station's waypoint (an index into WAYPOINTS). Later phases add stations here, not to the sailing engine. */
const STATION_WAYPOINT: Record<Station, number> = { skills: 0, journey: 3, projects: 10, contact: 12 };

/** A smooth path through `points` (world x, z) with an arc-length table, so its progress (0 … 1) is distance. */
export function createPath(points: readonly (readonly [number, number])[]) {
  const curve = new CatmullRomCurve3(
    points.map(([x, z]) => new Vector3(x, 0, z)),
    false,
    "centripetal", // no cusps or overshoot between unevenly spaced points
  );
  const SAMPLES = 2000;
  const lengths = new Float64Array(SAMPLES + 1);
  const a = new Vector3();
  const b = new Vector3();
  curve.getPoint(0, a);
  for (let i = 1; i <= SAMPLES; i++) {
    curve.getPoint(i / SAMPLES, b);
    lengths[i] = lengths[i - 1] + a.distanceTo(b);
    a.copy(b);
  }
  const length = lengths[SAMPLES];
  /** Curve parameter t for arc-length progress u (binary search in the table, linear in between). */
  const tAt = (u: number) => {
    const target = MathUtils.clamp(u, 0, 1) * length;
    let lo = 0;
    let hi = SAMPLES;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (lengths[mid] < target) lo = mid;
      else hi = mid;
    }
    const span = lengths[hi] - lengths[lo] || 1;
    return (lo + (target - lengths[lo]) / span) / SAMPLES;
  };
  const tangent = new Vector3();
  const point = new Vector3();
  return {
    length,
    /** Progress at point i (the curve passes through each point at an even parameter step). */
    uAt: (i: number) => lengths[Math.round((i / (points.length - 1)) * SAMPLES)] / length,
    /** Position (x, z) and heading (yaw; 0 = +z, positive towards +x) at u. Past either end it runs on straight. */
    pose(u: number, out = { x: 0, z: 0, yaw: 0 }) {
      const t = tAt(u);
      curve.getPoint(t, point);
      curve.getTangent(t, tangent);
      const beyond = (u - MathUtils.clamp(u, 0, 1)) * length;
      out.x = point.x + tangent.x * beyond;
      out.z = point.z + tangent.z * beyond;
      out.yaw = Math.atan2(tangent.x, tangent.z);
      return out;
    },
  };
}
export type Path = ReturnType<typeof createPath>;

const ROUTE = createPath(WAYPOINTS);
/** Route length (m). */
export const ROUTE_LENGTH = ROUTE.length;

const waypointU = ROUTE.uAt;

/** Each station's progress u along the route. */
export const STATION_U = Object.fromEntries(
  (Object.keys(STATION_WAYPOINT) as Station[]).map((s) => [s, waypointU(STATION_WAYPOINT[s])]),
) as Record<Station, number>;

/**
 * Where the journey stretch ends (m along the route): she cruises on through it while the achievements play
 * (sequences/journey.ts), never into the archipelago beyond (content/ports.ts, laid out from ARCHIPELAGO_AT).
 */
export const JOURNEY_END_U = 400 / ROUTE_LENGTH;
/** Where the archipelago's frame lies on the route (m): its islands are placed ahead of here, either side. */
export const ARCHIPELAGO_AT = 430;

/** The route at progress u: position (x, z) and heading. Past either end it runs on straight. */
export const routePose = (u: number, out = { x: 0, z: 0, yaw: 0 }) => ROUTE.pose(u, out);

/**
 * The voyage's live values. GSAP owns `u` (route progress), written only by the sequences that mean to sail her (Set
 * Sail, the journey film, the projects reveal, coasting to rest), always forward, bow first. Menu navigation never
 * moves her (sequences/travel.ts). The ship's render loop writes `speed` (m/s along the route) and `ground` (m/s over
 * the sea) from how she moved.
 */
export const voyage = {
  u: 0,
  speed: 0,
  ground: 0,
  /** A voyage off the route (to a project island): while set she follows it at progress `p`, not the route. */
  course: null as Path | null,
  p: 0,
};

/** On the route (not on, or at the end of, a voyage to an island): only then may route sequences move her. */
export const onRoute = () => voyage.course === null;

/** Back to the arrival: the ship at the start of the route, at rest, bow forward. */
export function resetVoyage() {
  voyage.u = 0;
  voyage.course = null;
  voyage.p = 0;
  voyage.speed = 0;
  voyage.ground = 0;
}

/** Ease 0 → 1 with start and end slopes (normalised speeds), each capped at 3, where it stays monotone. */
export function hermite(m0: number, m1 = 0) {
  let a = Math.max(m0, 0);
  let b = Math.max(m1, 0);
  const k = Math.min(1, 3 / (Math.hypot(a, b) || 1)); // inside the radius-3 circle: monotone (Fritsch–Carlson)
  a *= k;
  b *= k;
  return (x: number) => {
    const s = MathUtils.clamp(x, 0, 1);
    return (3 - 2 * s) * s * s + a * s * (1 - s) * (1 - s) - b * s * s * (1 - s);
  };
}
