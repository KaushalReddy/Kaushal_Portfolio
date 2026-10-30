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
/** The last waypoint of the journey stretch. */
const JOURNEY_END = 8;

const curve = new CatmullRomCurve3(
  WAYPOINTS.map(([x, z]) => new Vector3(x, 0, z)),
  false,
  "centripetal", // no cusps or overshoot between unevenly spaced points
);

// Arc-length table: cumulative length at evenly spaced curve parameters, so `u` is distance along the route.
const SAMPLES = 2000;
const lengths = new Float64Array(SAMPLES + 1);
{
  const a = new Vector3();
  const b = new Vector3();
  curve.getPoint(0, a);
  for (let i = 1; i <= SAMPLES; i++) {
    curve.getPoint(i / SAMPLES, b);
    lengths[i] = lengths[i - 1] + a.distanceTo(b);
    a.copy(b);
  }
}
/** Route length (m). */
export const ROUTE_LENGTH = lengths[SAMPLES];

/** Curve parameter t for arc-length progress u (binary search in the table, linear in between). */
function tAt(u: number) {
  const target = MathUtils.clamp(u, 0, 1) * ROUTE_LENGTH;
  let lo = 0;
  let hi = SAMPLES;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (lengths[mid] < target) lo = mid;
    else hi = mid;
  }
  const span = lengths[hi] - lengths[lo] || 1;
  return (lo + (target - lengths[lo]) / span) / SAMPLES;
}

/** Progress u at a waypoint (the curve passes through each waypoint at an even parameter step). */
const waypointU = (i: number) => lengths[Math.round((i / (WAYPOINTS.length - 1)) * SAMPLES)] / ROUTE_LENGTH;

/** Each station's progress u along the route. */
export const STATION_U = Object.fromEntries(
  (Object.keys(STATION_WAYPOINT) as Station[]).map((s) => [s, waypointU(STATION_WAYPOINT[s])]),
) as Record<Station, number>;

/** Where the journey stretch ends: the ship cruises on through it while the achievements play (sequences/journey.ts). */
export const JOURNEY_END_U = waypointU(JOURNEY_END);

const tangent = new Vector3();
const point = new Vector3();

/**
 * The route at progress u: position (x, z) and heading (yaw, radians; 0 = +z, positive turns towards +x). Past either
 * end the route runs on straight.
 */
export function routePose(u: number, out = { x: 0, z: 0, yaw: 0 }) {
  const t = tAt(u);
  curve.getPoint(t, point);
  curve.getTangent(t, tangent);
  const beyond = (u - MathUtils.clamp(u, 0, 1)) * ROUTE_LENGTH;
  out.x = point.x + tangent.x * beyond;
  out.z = point.z + tangent.z * beyond;
  out.yaw = Math.atan2(tangent.x, tangent.z);
  return out;
}

/**
 * The voyage's live values. GSAP owns `u` (route progress), written only by the sequences that mean to sail her (Set
 * Sail, the journey film, the projects reveal, coasting to rest), always forward, bow first. Menu navigation never
 * moves her (sequences/travel.ts). The ship's render loop writes `speed` (m/s along the route) and `ground` (m/s over
 * the sea) from how she moved.
 */
export const voyage = { u: 0, speed: 0, ground: 0 };

/** Back to the arrival: the ship at the start of the route, at rest, bow forward. */
export function resetVoyage() {
  voyage.u = 0;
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
