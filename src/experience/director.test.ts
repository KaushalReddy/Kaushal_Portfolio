import gsap from "gsap";
import { Object3D, Vector3 } from "three";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { audio } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";
import { orbit, orbitAround } from "@/scene/controls";
import { skipSequence, startDirector } from "./director";
import { ARRIVAL_CAMERA, HELM_CAMERA, welcomeTitle } from "./sequences/enteringHelm";
import { initialState, type ExpEvent } from "./machine";
import { useExp } from "./store";

vi.mock("@/audio/audio", () => ({
  audio: { play: vi.fn(), stopAll: vi.fn() },
}));

const wheel = new Object3D();
let stop: () => void;
let dispatched: ExpEvent[];
const dispatch = useExp.getState().dispatch;
useExp.setState({ dispatch: (e) => (dispatched.push(e), dispatch(e)) });

const send = (event: ExpEvent) => useExp.getState().dispatch(event);
const seqDone = () => dispatched.filter((e) => e.type === "SEQ_DONE");
const state = () => useExp.getState().state.name;
/** The running sequence (the newest top-level timeline). Tests scrub it instead of waiting for the ticker. */
const timeline = () => gsap.globalTimeline.getChildren(false, false, true).at(-1) as gsap.core.Timeline;

beforeEach(() => {
  vi.clearAllMocks();
  useExp.setState({ state: initialState });
  dispatched = [];
  stop = startDirector(() => wheel);
  send({ type: "BEGIN_VOYAGE" });
});

afterEach(() => {
  stop();
  gsap.globalTimeline.clear();
});

test("natural completion dispatches one SEQ_DONE and plays the cue once", () => {
  timeline().progress(1);
  expect(state()).toBe("intro");
  expect(seqDone()).toEqual([{ type: "SEQ_DONE", seq: "enteringHelm", runId: expect.any(Number) }]);
  expect(audio.play).toHaveBeenCalledTimes(1);
});

test("skip lands the camera, fires no unreached cues and dispatches once", () => {
  skipSequence();
  expect(state()).toBe("intro");
  expect(seqDone()).toHaveLength(1);
  expect(audio.play).not.toHaveBeenCalled();
  // The replayed onUpdate ran: aimed down the helm's line of sight.
  const aim = rig.target.clone().sub(rig.position).normalize();
  expect(aim.angleTo(HELM_CAMERA.target.clone().sub(HELM_CAMERA.position))).toBeLessThan(1e-6);
  expect(rig.position.distanceTo(HELM_CAMERA.position)).toBeLessThan(1e-6);
  expect(rig.fov).toBeCloseTo(HELM_CAMERA.fov);
  expect(rig.anchor).toBe(1); // on deck: carried by the ship
});

test("skip after a cue fired does not replay it", () => {
  timeline().progress(0.9);
  skipSequence();
  expect(audio.play).toHaveBeenCalledTimes(1);
  expect(seqDone()).toHaveLength(1);
});

test("double skip dispatches once", () => {
  skipSequence();
  skipSequence();
  expect(seqDone()).toHaveLength(1);
  expect(state()).toBe("intro");
});

test("restart mid-sequence kills the run, stops its sound and ignores its late completion", () => {
  const old = timeline();
  old.progress(0.9);
  send({ type: "RESTART" });
  expect(state()).toBe("arrival");
  expect(audio.stopAll).toHaveBeenCalledTimes(1);

  send({ type: "BEGIN_VOYAGE" });
  old.progress(1); // a stale run finishing late
  expect(seqDone()).toHaveLength(0);
  expect(audio.play).toHaveBeenCalledTimes(1);

  timeline().progress(1);
  expect(seqDone()).toHaveLength(1);
  expect(audio.play).toHaveBeenCalledTimes(2);
  expect(state()).toBe("intro");
});

test("navigate mid-sequence is ignored and the run still completes once", () => {
  timeline().progress(0.9);
  send({ type: "NAVIGATE", target: "projects" });
  expect(state()).toBe("enteringHelm");
  expect(audio.stopAll).not.toHaveBeenCalled();
  timeline().progress(1);
  expect(seqDone()).toHaveLength(1);
  expect(audio.play).toHaveBeenCalledTimes(1);
});

test("StrictMode-style double mount runs one sequence", () => {
  stop();
  gsap.globalTimeline.clear();
  useExp.setState({ state: initialState });
  dispatched = [];

  stop = startDirector(() => wheel);
  stop();
  stop = startDirector(() => wheel);
  send({ type: "BEGIN_VOYAGE" });
  expect(gsap.globalTimeline.getChildren(false, false, true)).toHaveLength(1);
  timeline().progress(1);
  expect(seqDone()).toHaveLength(1);
  expect(audio.play).toHaveBeenCalledTimes(1);
  expect(state()).toBe("intro");
});

test("nav stub: travelling completes once and lands on the station", () => {
  skipSequence(); // → intro
  useExp.setState({ state: { name: "arrival" } });
  send({ type: "NAVIGATE", target: "contact" });
  expect(state()).toBe("travelling");
  timeline().progress(1);
  expect(state()).toBe("contact");
  expect(seqDone().filter((e) => e.seq === "travelling")).toHaveLength(1);
});

test("the glide starts from the visitor's orbit pose without a jump", () => {
  send({ type: "RESTART" });
  orbit.grab();
  orbit.drag(400, -120, 1 / 60, 900);
  orbit.step(1 / 60, true);
  const live = orbitAround(ARRIVAL_CAMERA.position, orbit.az, orbit.el, new Vector3());
  expect(live.distanceTo(ARRIVAL_CAMERA.position)).toBeGreaterThan(10); // really orbited
  send({ type: "BEGIN_VOYAGE" });
  // CameraRig renders orbitAround(rig.position, rig.orbit): the orbit layer is now zero and the path starts at `live`.
  expect([rig.orbit.az, rig.orbit.el, orbit.az]).toEqual([0, 0, 0]);
  expect(rig.position.distanceTo(live)).toBeLessThan(1e-6);
  const first = rig.position.clone();
  timeline().progress(0.25 / 60 / 4); // first frame at 60 fps (0.25 frame of 4 s timeline, eased)
  expect(rig.position.distanceTo(first)).toBeLessThan(0.05);
});

test("the welcome title rides the glide: shown mid-journey, gone before the landing, cleared by skip and restart", () => {
  timeline().progress(0.05);
  const early = welcomeTitle.opacity;
  timeline().progress(0.45);
  expect(welcomeTitle.opacity).toBeGreaterThan(0.99);
  expect(welcomeTitle.opacity).toBeGreaterThan(early);
  timeline().progress(0.995);
  expect(welcomeTitle.opacity).toBe(0); // gone before the intro takes over
  send({ type: "RESTART" });
  expect(welcomeTitle.opacity).toBe(0);
  send({ type: "BEGIN_VOYAGE" });
  timeline().progress(0.45);
  skipSequence();
  expect(welcomeTitle.opacity).toBe(0);
});
