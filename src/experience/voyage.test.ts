import gsap from "gsap";
import { Object3D } from "three";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { audio } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";
import { constellation } from "@/scene/tech/icons";
import { skipSequence, startDirector } from "./director";
import { initialState, type ExpEvent } from "./machine";
import { MILESTONES, ROUTE_LENGTH, STANDOFF, STATION_U, voyage } from "./route";
import { useExp } from "./store";

vi.mock("@/audio/audio", () => ({
  audio: { play: vi.fn(), stopAll: vi.fn() },
}));

// Phase 4: Set Sail, the voyage and travel between stations (docs/PLAN.md Phase 4 acceptance).
const wheel = new Object3D();
let stop: () => void;
let dispatched: ExpEvent[];
const dispatch = useExp.getState().dispatch;
useExp.setState({ dispatch: (e) => (dispatched.push(e), dispatch(e)) });

const send = (event: ExpEvent) => useExp.getState().dispatch(event);
const state = () => useExp.getState().state.name;
const seqDone = () => dispatched.filter((e) => e.type === "SEQ_DONE");
/** The running sequence (the newest top-level timeline). */
const timeline = () => gsap.globalTimeline.getChildren(false, false, true).at(-1) as gsap.core.Timeline;

/** At the journey station: lying just short of its first marker, on whichever side she came from. */
const expectAtJourney = () =>
  expect(Math.abs(voyage.u - STATION_U.journey) * ROUTE_LENGTH).toBeCloseTo(STANDOFF, 2);

beforeEach(() => {
  vi.clearAllMocks();
  dispatched = [];
  useExp.setState({ state: initialState });
  stop = startDirector(() => wheel);
  // To the tech constellation: glide, reveal (both skipped), then reset the record.
  send({ type: "BEGIN_VOYAGE" });
  skipSequence();
  send({ type: "REVEAL_START" });
  skipSequence();
  expect(state()).toBe("techExplore");
  dispatched = [];
  vi.clearAllMocks();
});

afterEach(() => {
  stop();
  gsap.globalTimeline.clear();
});

test("Set Sail starts the departure once; it ends at the first station in the follow view, the constellation gone", () => {
  send({ type: "SET_SAIL" });
  const run = timeline();
  send({ type: "SET_SAIL" }); // a double tap: ignored once departing
  expect(timeline()).toBe(run);
  expect(state()).toBe("departing");
  run.progress(1);
  expect(state()).toBe("voyage");
  expect(seqDone()).toHaveLength(1);
  expectAtJourney();
  expect(rig.follow).toBe(1);
  expect(constellation.depart).toBe(1);
  expect(vi.mocked(audio.play).mock.calls.map(([c]) => c)).toEqual(["ropeTension", "windGust"]);
});

test("the ship waits for the wind: nothing moves during the anticipation, then it gathers way smoothly", () => {
  send({ type: "SET_SAIL" });
  const tl = timeline();
  tl.time(0.8);
  expect(voyage.u).toBe(0);
  // Accelerating: each equal slice of time covers more route than the last, early on.
  const at = (t: number) => (tl.time(t), voyage.u);
  const a = at(1.5) - at(1.0);
  const b = at(2.0) - at(1.5);
  const c = at(2.5) - at(2.0);
  expect(a).toBeGreaterThan(0);
  expect(b).toBeGreaterThan(a);
  expect(c).toBeGreaterThan(b);
});

test("skip lands the departure's end with no cues it had not reached, and one completion", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  expect(state()).toBe("voyage");
  expect(seqDone()).toHaveLength(1);
  expect(audio.play).not.toHaveBeenCalled();
  expectAtJourney();
});

test("a new destination mid-departure carries on from where the ship is: no jump, one completion", () => {
  send({ type: "SET_SAIL" });
  timeline().time(4);
  const u = voyage.u;
  expect(u).toBeGreaterThan(0);
  send({ type: "NAVIGATE", target: "projects" });
  expect(state()).toBe("travelling");
  expect(voyage.u).toBe(u); // the old run is gone; the new one starts where the ship is
  timeline().progress(1);
  expect(state()).toBe("port");
  expect(voyage.u).toBeCloseTo(STATION_U.projects, 5);
  expect(seqDone()).toHaveLength(1); // the cancelled departure never completes
});

test("changing course mid-passage: the latest destination wins; sailing back, the ship comes about in a sailed turn", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  send({ type: "NAVIGATE", target: "contact" });
  timeline().progress(0.5);
  const u = voyage.u;
  expect(u).toBeGreaterThan(STATION_U.journey);
  voyage.speed = 12; // under way, as the render loop measures it
  send({ type: "NAVIGATE", target: "journey" }); // back the way she came
  expect(voyage.u).toBe(u);
  const tl = timeline();
  // She carries on ahead while she turns off to starboard (no spinning on the spot), then heads back bow first.
  tl.time(2);
  expect(voyage.u).toBeGreaterThan(u);
  expect(voyage.side).toBeGreaterThan(0);
  expect(voyage.facing).toBe(1);
  tl.progress(1);
  expect(state()).toBe("voyage");
  expectAtJourney();
  expect(voyage.side).toBeCloseTo(0, 5); // back on the route
  expect(voyage.facing).toBe(-1);
});

test("Set Sail again after sailing home comes about first, so she never sails stern first", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  send({ type: "NAVIGATE", target: "skills" });
  skipSequence();
  expect(state()).toBe("techExplore");
  expect(voyage.facing).toBe(-1); // home, lying the way she came
  expect([voyage.u, voyage.side]).toEqual([0, 0]); // a skip through the turn lands exactly home, on the route
  voyage.speed = 0;
  send({ type: "SET_SAIL" });
  const tl = timeline();
  const uAt = (t: number) => (tl.time(t), voyage.u);
  // Leaving bow first means heading towards -u, round a turn to starboard, before sailing up the route.
  expect(uAt(3)).toBeLessThan(0);
  expect(voyage.side).toBeLessThan(0);
  tl.progress(1);
  expect(state()).toBe("voyage");
  expect(voyage.facing).toBe(1);
  expectAtJourney();
  expect(voyage.side).toBeCloseTo(0, 5);
});

test("progress never jumps and never overshoots the destination along a passage", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  send({ type: "NAVIGATE", target: "contact" });
  const tl = timeline();
  let prev = voyage.u;
  for (let i = 1; i <= 400; i++) {
    tl.progress(i / 400);
    expect(voyage.u).toBeGreaterThanOrEqual(prev - 1e-12);
    expect(voyage.u).toBeLessThanOrEqual(STATION_U.contact + 1e-9);
    expect(voyage.u - prev).toBeLessThan(0.02); // no single step of more than 2 % of the route
    prev = voyage.u;
  }
});

test("back to Skills after sailing: home again, the mast view and the constellation return", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  send({ type: "NAVIGATE", target: "skills" });
  timeline().progress(1);
  expect(state()).toBe("techExplore");
  expect(voyage.u).toBeCloseTo(0, 5);
  expect(rig.follow).toBe(0);
  expect(constellation.depart).toBe(0);
  expect(constellation.reveal).toBe(1);
});

test("choosing the station the ship is already at does not move it", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  const u = voyage.u;
  send({ type: "NAVIGATE", target: "journey" });
  timeline().progress(1);
  expect(state()).toBe("voyage");
  expect(voyage.u).toBe(u);
});

test("restart mid-passage: back at the arrival, the ship where she lay, the follow view off; the old run never completes", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  send({ type: "NAVIGATE", target: "contact" });
  const old = timeline();
  old.progress(0.4);
  send({ type: "RESTART" });
  expect(state()).toBe("arrival");
  expect([voyage.u, voyage.side, voyage.facing, rig.follow, constellation.depart]).toEqual([0, 0, 1, 0, 0]);
  const before = seqDone().length;
  old.progress(1); // a late completion of the killed run
  expect(seqDone()).toHaveLength(before);
});

test("Next and Previous sail between milestones: she stops short of each marker, bow towards it, its panel open", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  expect(useExp.getState().state).toEqual({ name: "voyage", milestone: MILESTONES[0].id });
  send({ type: "NAVIGATE", target: "journey", milestone: MILESTONES[1].id });
  skipSequence();
  expect(useExp.getState().state).toEqual({ name: "voyage", milestone: MILESTONES[1].id });
  expect((MILESTONES[1].u - voyage.u) * ROUTE_LENGTH).toBeCloseTo(STANDOFF, 2); // marker ahead
  expect(voyage.facing).toBe(1);
  send({ type: "NAVIGATE", target: "journey", milestone: MILESTONES[0].id }); // Previous: she comes about
  skipSequence();
  expect(useExp.getState().state).toEqual({ name: "voyage", milestone: MILESTONES[0].id });
  expect((voyage.u - MILESTONES[0].u) * ROUTE_LENGTH).toBeCloseTo(STANDOFF, 2); // marker ahead, sailing back
  expect(voyage.facing).toBe(-1);
});
