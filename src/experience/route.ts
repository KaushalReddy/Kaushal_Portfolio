import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { journey } from "@/content/journey";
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
  [-95, 265], // journey: the learning milestones are spread from here …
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
/** The last waypoint of the journey stretch: its milestones are spaced evenly from the journey station to here. */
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

/**
 * The learning journey's markers, in content order (content/journey.ts), spaced evenly along the journey stretch:
 * adding an entry adds a marker and a stop, with no code change. `u` is the marker's place on the route.
 */
export const MILESTONES = journey.map((entry, i, all) => ({
  id: entry.id,
  kind: entry.kind,
  u:
    STATION_U.journey +
    (all.length > 1 ? i / (all.length - 1) : 0) * (waypointU(JOURNEY_END) - STATION_U.journey),
}));
export type MilestoneId = (typeof journey)[number]["id"];

/** Metres short of a marker that the ship stops, so it lies ahead of her bow and in the follow view. */
export const STANDOFF = 32;
/** Metres to port of the route (facing +u) that the markers float, clear of the ship's track and wake. */
export const MARKER_SIDE = 24;

/**
 * Where the ship stops for milestone `id` (the first when none), coming from `fromU`: just short of its marker, in her
 * direction of travel.
 */
export function milestoneStop(id: string | undefined, fromU: number) {
  const m = MILESTONES.find((x) => x.id === id) ?? MILESTONES[0];
  const dir = m.u >= fromU ? 1 : -1;
  return m.u - (dir * STANDOFF) / ROUTE_LENGTH;
}

const tangent = new Vector3();
const point = new Vector3();

/**
 * The route at progress u, `side` metres to starboard of it (starboard when facing +u): position (x, z) and the
 * route's heading there (yaw, radians; 0 = +z, positive turns towards +x). Past either end the route runs on straight,
 * so a ship coming about at the first or last station has open water to turn in.
 */
export function routePose(u: number, out = { x: 0, z: 0, yaw: 0 }, side = 0) {
  const t = tAt(u);
  curve.getPoint(t, point);
  curve.getTangent(t, tangent);
  const beyond = (u - MathUtils.clamp(u, 0, 1)) * ROUTE_LENGTH;
  // Starboard of a heading (sin y, cos y) is (-cos y, sin y): port is +x at yaw 0.
  out.x = point.x + tangent.x * beyond - tangent.z * side;
  out.z = point.z + tangent.z * beyond + tangent.x * side;
  out.yaw = Math.atan2(tangent.x, tangent.z);
  return out;
}

/**
 * The voyage's live values. GSAP owns `u` (route progress), `side` (metres off the route to starboard, only while
 * coming about and settling back onto the route) and `facing` (+1: bow towards +u, −1: sailing back). The ship's render
 * loop writes `speed` (m/s along the route, signed) and `ground` (m/s over the sea) from how the ship moved; its
 * heading follows its motion (ship/Ship.tsx), so turns are sailed, never spun on the spot.
 */
export const voyage = { u: 0, side: 0, facing: 1, speed: 0, ground: 0 };

/** Back to the arrival: the ship at the start of the route, at rest, bow forward. */
export function resetVoyage() {
  voyage.u = 0;
  voyage.side = 0;
  voyage.facing = 1;
  voyage.speed = 0;
  voyage.ground = 0;
}

/**
 * Cruising limits of a passage between stations (the ship is ~34 m long): cinematic, quick enough that no station is
 * more than ~14 s away (owner, 2026-10-28: the trip home took too long).
 */
export const TRAVEL = { minSeconds: 6, maxSeconds: 14, cruise: 20 };

/**
 * Coming about: a sailed half circle to starboard (radius, metres), entered at the speed already under way and left at
 * `speed` m/s, never quicker than `minSeconds`. It ends 2 × radius off the route, which the passage then closes.
 */
export const COME_ABOUT = { radius: 20, speed: 12, minSeconds: 4.5 };

/** The half circle from `v0` m/s: its duration and its ease (heading change 0 … 1 over normalised time). */
export function comeAboutProfile(v0 = 0) {
  const arc = Math.PI * COME_ABOUT.radius;
  // About 5 s from rest: she gathers way into the turn and leaves it at its speed.
  const duration = Math.max(COME_ABOUT.minSeconds, arc / Math.max(v0, COME_ABOUT.speed));
  return { duration, ease: hermite((v0 * duration) / arc, (COME_ABOUT.speed * duration) / arc) };
}

/**
 * A passage of `distance` metres (≥ 0) starting at speed `v0` (m/s, ≥ 0, in the direction of travel) and ending at
 * rest: its duration and its ease (progress 0 … 1 over normalised time). A cubic Hermite: starts with the given speed,
 * eases to a stop, and never runs backwards (the start slope is capped where it would overshoot).
 */
export function travelProfile(distance: number, v0 = 0) {
  if (distance < 1e-6) return { duration: 0, ease: (x: number) => (x >= 1 ? 1 : x) };
  const duration = MathUtils.clamp((1.5 * distance) / TRAVEL.cruise, TRAVEL.minSeconds, TRAVEL.maxSeconds);
  return { duration, ease: hermite((v0 * duration) / distance) };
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

/** The milestone the ship lies at or nearest to (by its marker): where Next / Previous count from. */
export function nearestMilestone(u: number) {
  return MILESTONES.reduce((best, m) => (Math.abs(m.u - u) < Math.abs(best.u - u) ? m : best), MILESTONES[0]);
}
