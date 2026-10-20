import gsap from "gsap";
import { Object3D } from "three";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { audio } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";
import { skipSequence, startDirector } from "./director";
import { MAST_CAMERA } from "./sequences/helmToMast";
import { initialState, type ExpEvent } from "./machine";
import { useExp } from "./store";

vi.mock("@/audio/audio", () => ({ audio: { play: vi.fn(), stopAll: vi.fn() } }));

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
  send({ type: "WHEEL" });
});

afterEach(() => {
  stop();
  gsap.globalTimeline.clear();
});

test("natural completion dispatches one SEQ_DONE and plays the cue once", () => {
  timeline().progress(1);
  expect(state()).toBe("sailReveal");
  expect(seqDone()).toEqual([{ type: "SEQ_DONE", seq: "helm", runId: expect.any(Number) }]);
  expect(audio.play).toHaveBeenCalledTimes(1);
});

test("skip lands the camera, fires no unreached cues and dispatches once", () => {
  skipSequence();
  expect(state()).toBe("sailReveal");
  expect(seqDone()).toHaveLength(1);
  expect(audio.play).not.toHaveBeenCalled();
  expect(rig.target.y).toBeCloseTo(MAST_CAMERA.target.y); // the replayed onUpdate ran
  expect(rig.framing).toBe(0); // arrival lens shift fully released
});

test("skip after a cue fired does not replay it", () => {
  timeline().progress(0.3);
  skipSequence();
  expect(audio.play).toHaveBeenCalledTimes(1);
  expect(seqDone()).toHaveLength(1);
});

test("double skip dispatches once", () => {
  skipSequence();
  skipSequence();
  expect(seqDone()).toHaveLength(1);
  expect(state()).toBe("sailReveal");
});

test("restart mid-sequence kills the run, stops its sound and ignores its late completion", () => {
  const old = timeline();
  old.progress(0.3);
  send({ type: "RESTART" });
  expect(state()).toBe("arrival");
  expect(audio.stopAll).toHaveBeenCalledTimes(1);

  send({ type: "WHEEL" });
  old.progress(1); // a stale run finishing late
  expect(seqDone()).toHaveLength(0);
  expect(audio.play).toHaveBeenCalledTimes(1);

  timeline().progress(1);
  expect(seqDone()).toHaveLength(1);
  expect(audio.play).toHaveBeenCalledTimes(2);
  expect(state()).toBe("sailReveal");
});

test("navigate mid-sequence is ignored and the run still completes once", () => {
  timeline().progress(0.3);
  send({ type: "NAVIGATE", target: "projects" });
  expect(state()).toBe("helm");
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
  send({ type: "WHEEL" });
  expect(gsap.globalTimeline.getChildren(false, false, true)).toHaveLength(1);
  timeline().progress(1);
  expect(seqDone()).toHaveLength(1);
  expect(audio.play).toHaveBeenCalledTimes(1);
  expect(state()).toBe("sailReveal");
});

test("nav stub: travelling completes once and lands on the station", () => {
  skipSequence(); // → sailReveal
  useExp.setState({ state: { name: "arrival" } });
  send({ type: "NAVIGATE", target: "contact" });
  expect(state()).toBe("travelling");
  timeline().progress(1);
  expect(state()).toBe("contact");
  expect(seqDone().filter((e) => e.seq === "travelling")).toHaveLength(1);
});
