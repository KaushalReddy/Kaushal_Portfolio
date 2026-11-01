import gsap from "gsap";
import { FOLLOW_CAMERA, captureGlide, rig } from "@/scene/CameraRig";
import { dissolve } from "@/scene/ship/dissolve";
import { constellation } from "@/scene/tech/icons";
import type { Station } from "../machine";
import { ROUTE_LENGTH, hermite, voyage } from "../route";
import { MAST_CAMERA, MAST_SHOT } from "./cameras";
import { placeRevealCamera, revealEndPose } from "./sailReveal";
import { veiledCut } from "./setSail";

// Menu navigation between sections (NAVIGATE → travelling → the section; owner, 2026-10-29): a camera and content
// transition only. The ship is never sent anywhere: wherever she lies she stays, heading and route progress kept
// (if she was under way she coasts gently to rest, a few metres on, the way she was going). Sailing belongs to the
// sequences that mean it: Set Sail, the journey film, the projects reveal. Skills: the camera glides from wherever it
// is to the mast view and the constellation fades back in round her mast. Journey: straight into the film, which
// glides in from the current view. Contact: the follow view, until its own scene exists (Phase 6).

const DISSOLVE = 1.2;
/** Seconds of a section transition. */
const TRANSITION = 3;
/** Seconds of the hand-over from the glided mast pose to the mast view proper (they differ only by her bob). */
const HANDOVER = 0.8;
/** Seconds she takes to coast to rest if she was under way. */
const COAST = 2.5;

/** Still where the ship lies at arrival, never having sailed (the constellation and the mast view are its own). */
const atStart = () => voyage.u === 0 && rig.follow === 0 && constellation.depart === 0;

/** If she is under way, she coasts to rest the way she was going (from her speed, evenly slowing); never a voyage. */
function coastToRest(tl: gsap.core.Timeline) {
  const way = voyage.speed; // m/s, bow first
  if (way < 0.2) return;
  if (voyage.course && voyage.p >= 1) return; // docked at the island: she lies still for good
  const metres = (way * COAST) / 2;
  // On the route or on a voyage to an island: along whichever she is following.
  if (voyage.course)
    tl.to(voyage, { p: voyage.p + metres / voyage.course.length, duration: COAST, ease: hermite(2, 0) }, 0);
  else tl.to(voyage, { u: voyage.u + metres / ROUTE_LENGTH, duration: COAST, ease: hermite(2, 0) }, 0);
}

/**
 * Holds the camera exactly where it is in the follow layer (her heading frame), whatever owned it (a journey shot, the
 * aerial view, the follow view): the transition then moves it from there, with no jump.
 */
export function holdInFollow() {
  captureGlide(); // the current view, in her heading frame
  rig.follow = 1;
  rig.shot = -1;
  rig.hold = null;
  rig.pull = 0; // the follow view proper (the voyage draws it back itself)
}

export function travel(target: Station) {
  const tl = gsap.timeline();
  // Skills before ever sailing: framed from the mast at once, as before Phase 4.
  if (target === "skills" && atStart()) return tl.call(() => revealEndPose());
  // The journey's film takes over at once, carrying on from her speed, and glides in from the current view
  // (sequences/journey.ts).
  if (target === "journey") return tl;
  coastToRest(tl);

  holdInFollow();
  if (target === "skills") {
    // The camera glides round her to the mast view (from outside, never through the sails), then hands over to the
    // mast view proper (riding her heave and pitch; set up front, out of sight under the follow layer, so a skip
    // lands there too) and the constellation fades back in round the mast.
    const fov = rig.fov;
    placeRevealCamera(1);
    rig.fov = fov;
    rig.hold = MAST_SHOT;
    constellation.reveal = 1;
    tl.to(
      rig,
      {
        glide: 1,
        fov: MAST_CAMERA.fov,
        duration: TRANSITION,
        ease: "power2.inOut",
        onUpdate: () => (dissolve.value = DISSOLVE * Math.sin(Math.PI * rig.glide)),
      },
      0,
    )
      .to(rig, { follow: 0, duration: HANDOVER, ease: "sine.inOut" }, TRANSITION)
      .to(constellation, { depart: 0, duration: 2.2, ease: "power1.out" }, TRANSITION * 0.6);
    return tl;
  }
  // Elsewhere: the follow view behind her quarter, gliding round from the held view.
  if (constellation.depart < 1) tl.to(constellation, { depart: 1, duration: 1.2, ease: "power2.out" }, 0);
  tl.to(
    rig,
    {
      glide: 1,
      fov: FOLLOW_CAMERA.fov,
      duration: TRANSITION,
      ease: "power2.inOut",
      onUpdate: () => (dissolve.value = DISSOLVE * Math.sin(Math.PI * rig.glide)),
    },
    0,
  );
  return tl;
}

/** Reduced motion: a short veiled cut to the section's view; the ship stays exactly where she is. */
export function travelCut(target: Station) {
  return veiledCut(() => {
    dissolve.value = 0;
    rig.shot = -1;
    rig.glide = 1;
    if (target === "skills") {
      rig.follow = 0;
      constellation.depart = 0;
      revealEndPose();
    } else {
      rig.follow = 1;
      rig.fov = FOLLOW_CAMERA.fov;
      constellation.depart = 1;
    }
  });
}
