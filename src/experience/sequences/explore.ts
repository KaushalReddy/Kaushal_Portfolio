import gsap from "gsap";
import { districtOf } from "@/content/island";
import { holdView, rig } from "@/scene/CameraRig";
import { heights } from "@/scene/ports/sampler";
import { dissolve } from "@/scene/ship/dissolve";
import {
  AERIAL_FOV,
  checkpointFocus,
  districtFocus,
  harbourFocus,
  islandFocus,
  viewPosition,
  type Focus,
} from "../archipelago";
import { beginOrbit, endOrbit, islandOrbit } from "../islandOrbit";
import { cameraCurve } from "./projects";
import { veiledCut } from "./setSail";

// Moving round the island once she is docked (docs/PLAN.md Phase 6): the camera alone, never the ship. Each move glides
// from wherever the camera is to the focus's default view (the whole island, a district, a checkpoint) and hands over
// to the visitor's orbit there (scene/ports/IslandOrbit). A checkpoint's move is its short cinematic: in to the
// landmark, then a slow drift round it while its details appear (ui/IslandGuide).

const SECONDS = { island: 3.4, district: 3, checkpoint: 2.8 };
/** Radians a checkpoint's view drifts round the landmark after arriving, and over how long (s). */
const DRIFT = { angle: 0.45, seconds: 6 };

const aspect = () => (typeof window === "undefined" ? 16 / 9 : innerWidth / innerHeight);

/** The focus of a projects state (pure apart from the island's ground heights, filled once it is built). */
export function focusOf(state: { name: string; id?: string; district?: string }): Focus {
  if (state.name === "district" && state.id === "harbour") return harbourFocus();
  if (state.name === "district") return districtFocus(districtOf(state.id!)!, heights.at);
  if (state.name === "checkpoint") {
    const d = districtOf(state.district!)!;
    return checkpointFocus(
      d,
      d.checkpoints.find((c) => c.id === state.id)!,
      heights.at,
    );
  }
  return islandFocus(aspect());
}

/** Glides to `focus` (over the terrain, never through it) and hands over to the orbit there. */
export function toFocus(focus: Focus, seconds: number, fov = 45) {
  endOrbit();
  holdView();
  const to = viewPosition(focus);
  // Up and over between the two views: the arc's height above both ends grows with the distance travelled.
  const via = rig.position
    .clone()
    .lerp(to, 0.5)
    .setY(Math.max(rig.position.y, to.y) + Math.min(120, rig.position.distanceTo(to) * 0.25));
  const move = cameraCurve(via, rig.target.clone().lerp(focus.centre, 0.6), to, focus.centre);
  let t = 0;
  const glide = {
    get t() {
      return t;
    },
    set t(v: number) {
      t = v;
      move.t = v;
      if (v >= 1 && !islandOrbit.active) beginOrbit(focus); // a setter: a skip lands in the orbit too
    },
  };
  dissolve.value = 0;
  return gsap
    .timeline()
    .to(glide, { t: 1, duration: seconds, ease: "power2.inOut" }, 0)
    .to(rig, { fov, duration: seconds, ease: "power2.inOut" }, 0);
}

/** The island overview: the whole island from over the harbour. */
export const toIsland = () => toFocus(focusOf({ name: "island" }), SECONDS.island, AERIAL_FOV);
export const toDistrict = (id: string) => toFocus(focusOf({ name: "district", id }), SECONDS.district);
/** A checkpoint: in to the landmark, then a slow drift round it. */
export function toCheckpoint(district: string, id: string) {
  const tl = toFocus(focusOf({ name: "checkpoint", district, id }), SECONDS.checkpoint);
  return tl.to(
    islandOrbit.target,
    { az: `+=${DRIFT.angle}`, duration: DRIFT.seconds, ease: "sine.inOut" },
    SECONDS.checkpoint,
  );
}

/** Reduced motion: a short veiled cut straight to the focus's default view, the orbit there. */
export function toFocusCut(focus: Focus, fov = 45) {
  return veiledCut(() => {
    endOrbit();
    holdView();
    rig.position.copy(viewPosition(focus));
    rig.target.copy(focus.centre);
    rig.fov = fov;
    beginOrbit(focus);
  });
}
