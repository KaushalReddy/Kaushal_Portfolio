import gsap from "gsap";
import { Object3D } from "three";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { audio } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";
import { dissolve } from "@/scene/ship/dissolve";
import { braces } from "@/scene/ship/ropes";
import { sail } from "@/scene/ship/sail";
import { LAYOUTS, constellation, iconReveal, parentsOf } from "@/scene/tech/icons";
import { commitReveal, scrubReveal, skipSequence, startDirector } from "./director";
import { initialState, type ExpEvent } from "./machine";
import { MAST_CAMERA } from "./sequences/cameras";
import { REVEAL_LABELS, revealUi } from "./sequences/sailReveal";
import { useExp } from "./store";

vi.mock("@/audio/audio", () => ({ audio: { play: vi.fn(), stopAll: vi.fn() } }));
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock("@/lib/motion", () => ({ reducedMotion: () => motion.reduced }));

let stop: () => void;
let dispatched: ExpEvent[];
const dispatch = useExp.getState().dispatch;
useExp.setState({ dispatch: (e) => (dispatched.push(e), dispatch(e)) });
const send = (event: ExpEvent) => useExp.getState().dispatch(event);
const state = () => useExp.getState().state.name;
const seqDone = () => dispatched.filter((e) => e.type === "SEQ_DONE");
const reveal = () => gsap.globalTimeline.getChildren(false, false, true).at(-1) as gsap.core.Timeline;
const played = () => vi.mocked(audio.play).mock.calls.map(([cue]) => cue);
/** Scroll to `p` and let the eased scrub land (instead of waiting for the ticker). */
function scrollTo(p: number) {
  const tl = reveal();
  scrubReveal(p);
  gsap.getTweensOf(tl).forEach((t) => t.progress(1));
}
const at = (label: keyof typeof REVEAL_LABELS, offset = 0) =>
  (REVEAL_LABELS[label] + offset) / reveal().duration();
const parents = parentsOf(LAYOUTS.wide);
const icons = () => parents.map((_, i) => iconReveal(constellation.reveal, i, parents));

beforeEach(() => {
  vi.clearAllMocks();
  motion.reduced = false;
  useExp.setState({ state: initialState });
  dispatched = [];
  stop = startDirector(() => new Object3D());
  send({ type: "BEGIN_VOYAGE" });
  skipSequence(); // at the helm: intro
  send({ type: "REVEAL_START" });
  vi.clearAllMocks();
  dispatched = [];
});

afterEach(() => {
  stop();
  gsap.globalTimeline.clear();
});

test("the reveal waits for scrolling: nothing moves until the visitor scrolls, and it follows back and forth", () => {
  expect(state()).toBe("sailReveal");
  expect(reveal().paused()).toBe(true);
  expect(reveal().progress()).toBe(0);
  expect(sail.unfurl.value).toBe(0);
  expect(revealUi.intro).toBe(1);
  scrollTo(0.5);
  expect(sail.unfurl.value).toBeGreaterThan(0);
  expect(revealUi.intro).toBe(0);
  const half = sail.unfurl.value;
  scrollTo(0.2); // reversible until committed
  expect(sail.unfurl.value).toBeLessThan(half);
  expect(state()).toBe("sailReveal");
  expect(seqDone()).toHaveLength(0);
});

test("the ship never moves and the camera ends at the mast", () => {
  scrollTo(1);
  expect(state()).toBe("techExplore");
  expect(rig.position.distanceTo(MAST_CAMERA.position)).toBeLessThan(1e-6);
  expect(rig.target.distanceTo(MAST_CAMERA.target)).toBeLessThan(1e-6);
  expect(rig.anchor).toBe(1);
  expect(dissolve.value).toBeCloseTo(0, 6);
  expect([sail.unfurl.value, sail.belly.value, sail.luff.value, braces.slack.value]).toEqual([1, 1, 0, 0]);
});

test("icons appear only as the sail opens", () => {
  scrollTo(at("iconsAppear", -0.05));
  expect(sail.unfurl.value).toBeGreaterThan(0.7); // the sail is well open by now…
  expect(Math.max(...icons())).toBe(0); // …and no icon has shown yet
  scrollTo(at("iconsAppear", 1));
  expect(icons()[0]).toBeGreaterThan(0);
  scrollTo(1);
  expect(icons().every((o) => o === 1)).toBe(true);
});

test("cues sound on the first forward crossing only: scrubbing back and forth never replays them", () => {
  scrollTo(at("haul", 0.01));
  expect(played()).toEqual(["pulley", "ropeTension"]);
  scrollTo(0.05);
  scrollTo(at("haul", 0.01));
  expect(played()).toEqual(["pulley", "ropeTension"]);
  scrollTo(1);
  expect(played()).toEqual(["pulley", "ropeTension", "windGust", "techAppear"]);
  expect(seqDone()).toHaveLength(1);
});

test("commit plays from where the visitor left off to the end, once", () => {
  scrollTo(0.3);
  commitReveal();
  commitReveal(); // a second Unfurl press or key changes nothing
  expect(reveal().paused()).toBe(false);
  scrubReveal(0); // scrolling after the commit cannot pull it back
  expect(gsap.getTweensOf(reveal())).toHaveLength(0);
  reveal().progress(1);
  expect(state()).toBe("techExplore");
  expect(seqDone()).toHaveLength(1);
});

test("skip mid-reveal lands the end pose with no stray cues and one completion", () => {
  scrollTo(0.1);
  scrubReveal(0.9); // a scrub still in flight must not pull the skipped timeline back
  skipSequence();
  skipSequence();
  expect(state()).toBe("techExplore");
  expect(seqDone()).toHaveLength(1);
  expect(played()).toEqual([]);
  expect(sail.unfurl.value).toBe(1);
  expect(constellation.reveal).toBe(1);
  expect(rig.position.distanceTo(MAST_CAMERA.position)).toBeLessThan(1e-6);
});

test("restart mid-reveal furls the sail, hides the icons, silences the run and ignores its late completion", () => {
  const old = reveal();
  scrollTo(0.8);
  send({ type: "RESTART" });
  expect(state()).toBe("arrival");
  expect(audio.stopAll).toHaveBeenCalledTimes(1);
  expect([sail.unfurl.value, constellation.reveal, revealUi.intro]).toEqual([0, 0, 1]);
  expect(braces.slack.value).toBeGreaterThan(0);
  old.progress(1);
  expect(state()).toBe("arrival");
});

test("navigating away mid-reveal sets the sail; arriving at Skills by the nav lands the reveal's end", () => {
  scrollTo(0.4);
  send({ type: "NAVIGATE", target: "journey" });
  expect(state()).toBe("travelling");
  expect([sail.unfurl.value, constellation.reveal, revealUi.intro]).toEqual([1, 0, 0]);
  send({ type: "NAVIGATE", target: "skills" });
  reveal().progress(1); // the travel stub
  expect(state()).toBe("techExplore");
  expect(constellation.reveal).toBe(1);
  expect(rig.position.distanceTo(MAST_CAMERA.position)).toBeLessThan(1e-6);
  expect(seqDone()).toHaveLength(1); // only the travel's; the cancelled reveal never completes
});

test("reduced motion: the reveal is a short veiled cut that plays without scrolling", () => {
  send({ type: "RESTART" });
  send({ type: "BEGIN_VOYAGE" });
  skipSequence();
  motion.reduced = true;
  send({ type: "REVEAL_START" });
  const cut = reveal();
  expect(cut.paused()).toBe(false);
  expect(cut.duration()).toBeLessThan(1);
  scrubReveal(0.5); // no scrubbing
  expect(gsap.getTweensOf(cut)).toHaveLength(0);
  cut.progress(0.6);
  expect(revealUi.veil).toBeGreaterThan(0.5); // the cut happens under the veil
  expect(sail.unfurl.value).toBe(1);
  cut.progress(1);
  expect(revealUi.veil).toBe(0);
  expect(state()).toBe("techExplore");
});
