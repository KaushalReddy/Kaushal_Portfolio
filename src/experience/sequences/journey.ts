import gsap from "gsap";
import { captureGlide, rig } from "@/scene/CameraRig";
import { dissolve } from "@/scene/ship/dissolve";
import { constellation } from "@/scene/tech/icons";
import { JOURNEY_END_U, ROUTE_LENGTH, hermite, onRoute, voyage } from "../route";
import { shotFor } from "./cameras";

// The learning journey (docs/PLAN.md Phase 5; owner, 2026-10-29): a short film. Each entry in content/journey.ts gets
// its own cinematic shot of the ship (sequences/cameras.ts) while she sails gently on, and its title (ui/JourneyReel).
// The camera glides into each shot from wherever it is, round the ship, then makes the shot's move; the film advances
// by itself unless paused (she then eases to a stop on the held shot). One shot is one director run, so Previous /
// Next, a new destination or a restart cancel it cleanly, and the next glide starts from where the camera is.

/** Seconds each entry holds the screen, and the glide into it at the start. */
export const SHOT_SECONDS = 8;
export const GLIDE_SECONDS = 2.2;
/** Her speed through the film (m/s, about 12 knots): under way without the sea rushing by. */
export const CRUISE = 6;
/** Seconds she takes to come smoothly to rest once the last shot is over (owner, 2026-10-30). */
const STOP_SECONDS = 3.5;
/** Seconds she takes to come gently to rest when the film is paused. */
const COAST = 6;
/** Metres the glide's path may come within the rigging: the proximity dissolve covers it. */
const DISSOLVE = 1.2;

/** Whether the film advances by itself (DOM-owned: the Pause control). Reduced motion starts it paused. */
export const reel = { paused: false };

/**
 * Route progress she may sail on to: ahead only, never beyond the journey stretch, never off a voyage to an island
 * (past the stretch, or alongside an island, she holds still while the shots play round her).
 */
function cruiseTo(metres: number) {
  if (!onRoute()) return voyage.u;
  return Math.max(voyage.u, Math.min(voyage.u + metres / ROUTE_LENGTH, JOURNEY_END_U));
}

/** Into shot `index`: the camera starts gliding from where it is (set at once: a skip suppresses callbacks). */
function enter(index: number) {
  captureGlide();
  rig.follow = 1;
  rig.shot = index;
  rig.shotT = 0;
}

/**
 * Entry `index` (its place in content/journey.ts). `advance` moves the film on; called at the end unless paused.
 * On the `last` entry she comes to rest within the shot and lies still: the journey is over.
 */
export function journeyShot(index: number, advance: () => void, last = false) {
  const shot = shotFor(index)!;
  enter(index);
  const tl = gsap
    .timeline()
    .to(
      rig,
      {
        glide: 1,
        duration: GLIDE_SECONDS,
        ease: "power2.inOut",
        onUpdate: () => (dissolve.value = DISSOLVE * Math.sin(Math.PI * rig.glide)),
      },
      0,
    )
    .to(rig, { fov: shot.fov, duration: GLIDE_SECONDS, ease: "power2.inOut" }, 0)
    .to(rig, { shotT: 1, duration: SHOT_SECONDS, ease: "sine.inOut" }, 0)
    .to(rig, { fov: shot.fovTo, duration: SHOT_SECONDS - GLIDE_SECONDS, ease: "sine.inOut" }, GLIDE_SECONDS);
  // Leaving the tech stack (Journey from Skills): it fades off the sail as the camera glides away.
  if (constellation.depart < 1) tl.to(constellation, { depart: 1, duration: 1.2, ease: "power2.out" }, 0);
  // Sailing on: gathering way (or carrying on), leaving the shot at CRUISE (end slope 1).
  // Docked at the project island she lies still for good: the film's shots play round her, she never sails.
  const sails = onRoute();
  const from = Math.max(0, voyage.speed);
  const metres = CRUISE * SHOT_SECONDS;
  if (sails)
    tl.to(
      voyage,
      { u: cruiseTo(metres), duration: SHOT_SECONDS, ease: hermite((from * SHOT_SECONDS) / metres, 1) },
      0,
    );
  if (last) {
    if (!sails) return tl;
    // The journey is over: she sails through the last shot, then slows smoothly to rest from her cruising speed
    // (start slope 2: an even deceleration) and lies still (owner, 2026-10-30).
    return tl.to(
      voyage,
      { u: () => cruiseTo((CRUISE * STOP_SECONDS) / 2), duration: STOP_SECONDS, ease: hermite(2, 0) },
      SHOT_SECONDS,
    );
  }
  tl.call(() => void (reel.paused || advance()), [], SHOT_SECONDS);
  if (sails)
    // Paused: she eases to a stop, the shot holding.
    tl.to(
      voyage,
      { u: () => cruiseTo((CRUISE * COAST) / 2), duration: COAST, ease: "power1.out" },
      SHOT_SECONDS,
    );
  return tl;
}

/** Reduced motion: the shot held still at its middle, cut to at once; she lies still; nothing advances. */
export function journeyShotStill(index: number) {
  const shot = shotFor(index)!;
  enter(index);
  rig.glide = 1;
  rig.shotT = 0.5;
  rig.fov = (shot.fov + shot.fovTo) / 2;
  return gsap.timeline();
}
