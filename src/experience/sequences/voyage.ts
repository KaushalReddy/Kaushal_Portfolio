import gsap from "gsap";
import { Vector3 } from "three";
import { FOLLOW_CAMERA, holdView, rig } from "@/scene/CameraRig";
import { dissolve } from "@/scene/ship/dissolve";
import { arrivalShots, courseToHarbour } from "../archipelago";
import { hermite, onRoute, routePose, voyage } from "../route";
import { cameraCurve } from "./projects";
import { revealUi } from "./sailReveal";
import { veiledCut } from "./setSail";
import { holdInFollow } from "./travel";

// The arrival (docs/PLAN.md Phase 6; owner, 2026-10-30): her ONE voyage, to the island's one harbour, after which she
// lies still for good. Departure: the camera glides down behind her as she gathers way, the island ahead; a short
// sea mist (not a long crossing) takes her most of the way; out of it, the approach: a low shot off her bow with the
// whole island rising behind the harbour, drifting up and round as she comes in through the mouth, slows and lies
// alongside the main pier. Then `island`: the overview (sequences/explore.ts).

export const ARRIVAL = {
  /** Seconds the camera takes to come down into the follow view. */
  intoFollow: 3.5,
  /** Seconds she sails before the mist is thickest, and metres she covers in that time. */
  departure: 7,
  departureMetres: 95,
  /** Seconds the mist takes to close and to clear. */
  mistIn: 0.9,
  mistOut: 1.5,
  /** Metres of the approach after the mist, and the seconds it takes (slowing to rest at the berth). */
  approachMetres: 230,
  approach: 13,
  /** The approach shot's extra settle after she stops (s). */
  settle: 1.5,
};
const DISSOLVE = 1.2;

/** Where she lies now (on the route or where her course left her): world x, z and heading. */
function here() {
  return onRoute() ? routePose(voyage.u) : voyage.course!.pose(voyage.p);
}

/** True once she lies at the berth (her course ends there and she has reached its end). */
export function docked() {
  return !onRoute() && voyage.p >= 1;
}

export function arrive() {
  if (docked()) return gsap.timeline().to({}, { duration: 0.05 }); // already alongside: straight to the overview
  const course = courseToHarbour(here());
  voyage.course = course; // pose(0) is exactly where she lies, heading the way she points: no jump
  voyage.p = 0;
  const pMist = Math.min(0.4, ARRIVAL.departureMetres / course.length);
  const pApproach = Math.max(pMist, 1 - ARRIVAL.approachMetres / course.length);
  const shots = arrivalShots();
  const mistAt = 0.4 + ARRIVAL.departure;
  holdInFollow();
  // Under the mist: she is carried on to the approach and the camera cut to the approach shot. A setter, not a
  // callback, so a skip lands here too (a skip renders every tween's end).
  let done = 0;
  const cut = {
    get k() {
      return done;
    },
    set k(v: number) {
      done = v;
      if (v < 1 || voyage.p >= pApproach) return;
      voyage.p = pApproach;
      holdView();
      rig.position.copy(shots.a.position);
      rig.target.copy(shots.a.target);
      rig.pull = 0;
      rig.fov = 45;
      dissolve.value = 0;
    },
  };
  // The approach shot: from the cut's composition, drifting up and round to frame her alongside the pier.
  let move: ReturnType<typeof cameraCurve> | null = null;
  let t = 0;
  const approach = {
    get t() {
      return t;
    },
    set t(v: number) {
      move ??= cameraCurve(
        new Vector3().lerpVectors(shots.a.position, shots.b.position, 0.5).setY(shots.b.position.y + 25),
        new Vector3().lerpVectors(shots.a.target, shots.b.target, 0.5),
        shots.b.position,
        shots.b.target,
      );
      t = v;
      move.t = v;
    },
  };
  return (
    gsap
      .timeline()
      // Departure: down into the follow view behind her, round her, never through the rigging; she gathers way.
      .to(
        rig,
        {
          glide: 1,
          fov: FOLLOW_CAMERA.fov,
          duration: ARRIVAL.intoFollow,
          ease: "power2.inOut",
          onUpdate: () => (dissolve.value = DISSOLVE * Math.sin(Math.PI * rig.glide)),
        },
        0,
      )
      .to(voyage, { p: pMist, duration: ARRIVAL.departure, ease: hermite(0, 1.6) }, 0.4)
      .to(rig, { pull: 0.6, duration: ARRIVAL.departure - 1.5, ease: "sine.inOut" }, 1.5)
      // The sea mist: closes, she is carried on, clears on the approach.
      .to(revealUi, { mist: 1, duration: ARRIVAL.mistIn, ease: "power1.in" }, mistAt - ARRIVAL.mistIn)
      .to(cut, { k: 1, duration: 0.01 }, mistAt)
      .to(revealUi, { mist: 0, duration: ARRIVAL.mistOut, ease: "power1.out" }, mistAt + 0.05)
      // The approach: on in through the harbour mouth, slowing to rest alongside the pier.
      .to(voyage, { p: 1, duration: ARRIVAL.approach, ease: hermite(1.6, 0) }, mistAt + 0.02)
      .to(approach, { t: 1, duration: ARRIVAL.approach + ARRIVAL.settle, ease: "sine.inOut" }, mistAt + 0.05)
  );
}

/** Reduced motion: a short veiled cut to her alongside the pier, seen from the berth shot. */
export function arriveCut() {
  if (docked()) return gsap.timeline().to({}, { duration: 0.05 });
  const course = courseToHarbour(here());
  const { b } = arrivalShots();
  return veiledCut(() => {
    voyage.course = course;
    voyage.p = 1;
    holdView();
    rig.position.copy(b.position);
    rig.target.copy(b.target);
    rig.pull = 0;
    rig.fov = 45;
    dissolve.value = 0;
  });
}
