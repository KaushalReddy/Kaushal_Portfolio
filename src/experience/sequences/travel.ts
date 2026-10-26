import gsap from "gsap";
import { rig } from "@/scene/CameraRig";
import { dissolve } from "@/scene/ship/dissolve";
import { constellation } from "@/scene/tech/icons";
import type { Station } from "../machine";
import { ROUTE_LENGTH, STATION_U, STOP, hermite, travelProfile, voyage } from "../route";
import { placeRevealCamera, revealEndPose } from "./sailReveal";
import { toFollow, veiledCut } from "./setSail";

// Travel between stations (NAVIGATE; docs/PLAN.md Phase 4): the one controller of route progress once under way.
// Built from wherever the ship is when the destination is chosen, so a new destination mid-passage carries on
// smoothly: same direction, it continues from its current speed; the other way, it eases to a stop, comes about and
// sails back bow first. The camera follows from the ship (CameraRig); back at Skills it returns to the mast view.

const DISSOLVE = 1.2;
/** Seconds to come about (a full 180°). */
const TURN_SECONDS = 4;

/** Still where the ship lies at arrival, never having sailed (the constellation and the mast view are its own). */
const atStart = () => voyage.u === 0 && rig.follow === 0 && constellation.depart === 0;

export function travel(target: Station) {
  const tl = gsap.timeline();
  // Skills before ever sailing: framed from the mast at once, as before Phase 4.
  if (target === "skills" && atStart()) return tl.call(() => revealEndPose());

  const toU = STATION_U[target];
  const dir = Math.sign(toU - voyage.u);
  // Leave the constellation behind and take up the follow view (from the helm, the mast or the arrival view).
  if (constellation.depart < 1) tl.to(constellation, { depart: 1, duration: 2, ease: "power1.in" }, 0);
  let at = 0;
  if (rig.follow < 1) {
    toFollow(tl, 0, 3.5);
    at = 0.8; // the camera is on its way before the ship gathers way
  }

  if (dir !== 0) {
    const ahead = voyage.speed * dir; // m/s towards the destination (negative: still running the other way)
    let fromU = voyage.u;
    if (ahead < -0.5) {
      // Running the wrong way: ease to a stop first.
      const v = -ahead;
      const metres = v * STOP.metresPerMps;
      fromU = voyage.u - (dir * metres) / ROUTE_LENGTH;
      tl.to(voyage, { u: fromU, duration: STOP.seconds, ease: hermite((v * STOP.seconds) / metres) }, at);
      at += STOP.seconds;
    }
    const bow = dir > 0 ? 0 : Math.PI; // the bow leads
    const turn = Math.abs(bow - voyage.turn);
    if (turn > 1e-3) {
      const seconds = Math.max(1, (TURN_SECONDS * turn) / Math.PI);
      tl.to(voyage, { turn: bow, duration: seconds, ease: "sine.inOut" }, at);
      at += seconds;
    }
    const v0 = ahead > 0.5 && turn <= 1e-3 ? ahead : 0;
    const { duration, ease } = travelProfile(Math.abs(toU - fromU) * ROUTE_LENGTH, v0);
    tl.to(voyage, { u: toU, duration, ease }, at);
    at += duration;
  }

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

/** Reduced motion: a short veiled cut to the destination. */
export function travelCut(target: Station) {
  return veiledCut(() => {
    voyage.u = STATION_U[target];
    voyage.turn = 0;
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
