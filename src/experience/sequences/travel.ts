import gsap from "gsap";
import { rig } from "@/scene/CameraRig";
import { dissolve } from "@/scene/ship/dissolve";
import { constellation } from "@/scene/tech/icons";
import type { Station } from "../machine";
import {
  COME_ABOUT,
  ROUTE_LENGTH,
  STATION_U,
  comeAboutProfile,
  milestoneStop,
  travelProfile,
  voyage,
} from "../route";
import { placeRevealCamera, revealEndPose } from "./sailReveal";
import { toFollow, veiledCut } from "./setSail";

// Travel between stations (NAVIGATE; docs/PLAN.md Phase 4): the one controller of route progress once under way.
// Built from wherever the ship is when the destination is chosen, so a new destination mid-passage carries on
// smoothly: same direction, it continues from its current speed; the other way, it comes about in a sailed half circle
// (from whatever speed it has) and sails back bow first, closing back onto the route as it goes. The camera follows from the ship (CameraRig); back at Skills it returns to the mast view.

const DISSOLVE = 1.2;
/** Seconds before arriving home that the camera starts back to the mast view. */
const HOMECOMING_LEAD = 2.5;

/** Still where the ship lies at arrival, never having sailed (the constellation and the mast view are its own). */
const atStart = () => voyage.u === 0 && rig.follow === 0 && constellation.depart === 0;

/** Where a passage to `target` ends from where the ship is now; the journey station is its first milestone's stop. */
export function destinationU(target: Station, milestone?: string) {
  return target === "journey" ? milestoneStop(milestone, voyage.u) : STATION_U[target];
}

export function travel(target: Station, milestone?: string) {
  const tl = gsap.timeline();
  // Skills before ever sailing: framed from the mast at once, as before Phase 4.
  if (target === "skills" && atStart()) return tl.call(() => revealEndPose());

  // Leave the constellation behind and take up the follow view (from the helm, the mast or the arrival view).
  if (constellation.depart < 1) tl.to(constellation, { depart: 1, duration: 1.2, ease: "power2.out" }, 0);
  let at = 0;
  if (rig.follow < 1) {
    toFollow(tl, 0, 3.5);
    at = 0.8; // the camera is on its way before the ship gathers way
  }

  const end = passage(tl, destinationU(target, milestone), at);
  // Home: the mast view starts coming back as she slows into the station, not after she stops.
  at = target === "skills" ? Math.max(at, end - HOMECOMING_LEAD) : end;

  if (target === "skills") {
    // Home again: the mast view returns (its base pose set first, out of sight under the follow view) and the
    // constellation fades back in round the mast.
    tl.call(
      () => {
        placeRevealCamera(1);
        constellation.reveal = 1;
      },
      [],
      at,
    )
      .to(
        rig,
        {
          follow: 0,
          duration: 3.5,
          ease: "power2.inOut",
          onUpdate: () => (dissolve.value = DISSOLVE * Math.sin(Math.PI * rig.follow)),
        },
        at,
      )
      .to(constellation, { depart: 0, duration: 2.5, ease: "power1.out" }, at + 1);
  }
  return tl;
}

/**
 * Adds the ship's passage to route progress `toU` to `tl` at `at`, from wherever she is and whichever way she faces; returns when
 * it ends. Facing away from the destination, she first comes about: a half circle to starboard, so her heading (which
 * follows her motion) swings round as she sails it. Each passage also closes any offset left beside the route.
 */
export function passage(tl: gsap.core.Timeline, toU: number, at: number) {
  const dir = Math.sign(toU - voyage.u);
  if (dir === 0) return at;
  const facing = voyage.facing;
  const way = Math.max(0, voyage.speed * facing); // m/s under way, bow first
  let v0 = way;
  if (facing !== dir) {
    const { duration, ease } = comeAboutProfile(way);
    const fromU = voyage.u;
    const fromSide = voyage.side;
    // A setter, not onUpdate: a skip replays every onUpdate after the whole run, which would put her back mid-sea.
    let angle = 0;
    const turn = {
      get angle() {
        return angle;
      },
      set angle(a: number) {
        angle = a;
        voyage.u = fromU + (facing * COME_ABOUT.radius * Math.sin(a)) / ROUTE_LENGTH;
        voyage.side = fromSide + facing * COME_ABOUT.radius * (1 - Math.cos(a));
        voyage.facing = a < Math.PI / 2 ? facing : -facing;
      },
    };
    tl.to(turn, { angle: Math.PI, duration, ease }, at);
    at += duration;
    v0 = COME_ABOUT.speed;
  }
  // From where the turn (if any) leaves her: the turn ends level with where it began.
  const distance = Math.abs(toU - voyage.u) * ROUTE_LENGTH;
  const { duration, ease } = travelProfile(distance, v0);
  tl.to(voyage, { u: toU, duration, ease }, at);
  // Back onto the route over the first part of the passage (its start value is read when it starts, after the turn).
  tl.to(voyage, { side: 0, duration: Math.min(duration * 0.7, 12), ease: "sine.inOut" }, at);
  return at + duration;
}

/** Reduced motion: a short veiled cut to the destination. */
export function travelCut(target: Station, milestone?: string) {
  return veiledCut(() => {
    voyage.u = destinationU(target, milestone);
    voyage.side = 0;
    voyage.facing = 1;
    dissolve.value = 0;
    if (target === "skills") {
      rig.follow = 0;
      constellation.depart = 0;
      revealEndPose();
    } else {
      rig.follow = 1;
      constellation.depart = 1;
    }
  });
}
