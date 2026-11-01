import gsap from "gsap";
import { Object3D } from "three";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { audio } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";
import { constellation } from "@/scene/tech/icons";
import { setJourneyPaused, skipSequence, startDirector } from "./director";
import { initialState, type ExpEvent } from "./machine";
import { journey } from "@/content/journey";
import { JOURNEY_END_U, ROUTE_LENGTH, routePose, voyage } from "./route";
import { CRUISE, SHOT_SECONDS } from "./sequences/journey";
import { island } from "@/content/island";
import { islandToWorld } from "./archipelago";
import { revealUi } from "./sequences/sailReveal";
import { ARRIVAL } from "./sequences/voyage";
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

test("Set Sail: she starts sailing at once, the wind fills the sail and the constellation goes, then the film", () => {
  send({ type: "SET_SAIL" });
  const run = timeline();
  send({ type: "SET_SAIL" }); // a double tap: ignored once departing
  expect(timeline()).toBe(run);
  expect(state()).toBe("departing");
  expect(run.duration()).toBeLessThan(1.5); // the film follows at once
  const at = (t: number) => (run.time(t), voyage.u);
  expect(at(0.3)).toBeGreaterThan(0); // moving from the click
  expect(at(0.9) - at(0.6)).toBeGreaterThan(at(0.6) - at(0.3)); // gathering way, smoothly
  run.progress(1);
  expect(useExp.getState().state).toEqual({ name: "voyage", milestone: journey[0].id });
  expect(seqDone()).toHaveLength(1);
  expect(constellation.depart).toBe(1);
  expect([rig.follow, rig.shot]).toEqual([1, 0]); // the first shot is gliding in
  expect(vi.mocked(audio.play).mock.calls.map(([c]) => c)).toEqual(["ropeTension", "windGust"]);
});

test("in the film she gathers way smoothly from rest, then sails on at an even, unhurried pace", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  expect(voyage.u * ROUTE_LENGTH).toBeCloseTo(0.7, 3); // she started sailing at the click, gathering way
  const tl = timeline();
  const at = (t: number) => (tl.time(t), voyage.u * ROUTE_LENGTH);
  const a = at(1) - at(0);
  const b = at(2) - at(1);
  expect(a).toBeGreaterThan(0);
  expect(b).toBeGreaterThan(a); // gathering way
  const pace = (at(SHOT_SECONDS) - at(SHOT_SECONDS - 0.5)) / 0.5;
  expect(pace).toBeCloseTo(CRUISE, 0); // leaves the shot at cruising speed (~8 knots)
});

test("skip lands the departure's end with no cues it had not reached, and one completion", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  expect(state()).toBe("voyage");
  expect(seqDone()).toHaveLength(1);
  expect(audio.play).not.toHaveBeenCalled();
  expect(voyage.u * ROUTE_LENGTH).toBeCloseTo(0.7, 3);
});

/** Runs `tl` on to its end in small steps, checking route progress never goes backwards. */
function neverBack(tl: gsap.core.Timeline) {
  let prev = voyage.u;
  const from = tl.progress(); // on from wherever the run is now
  for (let i = 1; i <= 100; i++) {
    tl.progress(from + ((1 - from) * i) / 100);
    expect(voyage.u).toBeGreaterThanOrEqual(prev - 1e-12);
    prev = voyage.u;
  }
}

test("menu navigation mid-film never sails her anywhere: she coasts to rest a few metres on, the way she was going", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  timeline().time(4);
  const u = voyage.u;
  voyage.speed = 4; // under way, as the render loop measures it
  send({ type: "NAVIGATE", target: "contact" });
  expect(state()).toBe("travelling");
  expect(voyage.u).toBe(u); // the old run is gone; nothing jumps
  neverBack(timeline());
  expect(state()).toBe("contact");
  const metres = (voyage.u - u) * ROUTE_LENGTH;
  expect(metres).toBeGreaterThan(0);
  expect(metres).toBeLessThan(6); // a coast to rest, not a voyage
});

test("Skills and Journey from anywhere: camera and content transitions only; the ship never goes back", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  timeline().time(SHOT_SECONDS - 1);
  voyage.speed = 0;
  const route: number[] = [voyage.u];
  const entered: string[] = [];
  const unsubscribe = useExp.subscribe((st) => entered.push(st.state.name));
  // Skills from the film: the mast view and the constellation come back where she lies.
  send({ type: "NAVIGATE", target: "skills" });
  neverBack(timeline());
  expect(state()).toBe("techExplore");
  expect([rig.follow, constellation.depart, constellation.reveal]).toEqual([0, 0, 1]);
  route.push(voyage.u);
  // Journey from Skills: the film starts at once from where she lies (no departure replayed, no route reset).
  send({ type: "NAVIGATE", target: "journey" });
  skipSequence();
  timeline().time(1.5);
  expect(constellation.depart).toBe(1); // the tech stack has faded off the sail
  expect(useExp.getState().state).toEqual({ name: "voyage", milestone: journey[0].id });
  neverBack(timeline());
  route.push(voyage.u);
  // The projects, then Skills and Journey from the selector.
  send({ type: "NAVIGATE", target: "projects" });
  skipSequence();
  route.push(voyage.u);
  send({ type: "NAVIGATE", target: "skills" });
  neverBack(timeline());
  route.push(voyage.u);
  send({ type: "NAVIGATE", target: "journey" });
  skipSequence();
  neverBack(timeline()); // past the journey stretch the film holds her still rather than sailing back to it
  route.push(voyage.u);
  for (let i = 1; i < route.length; i++) expect(route[i]).toBeGreaterThanOrEqual(route[i - 1]);
  unsubscribe();
  expect(entered).not.toContain("departing"); // the Set Sail departure is never replayed by navigation
});

test("quick successive menu picks end in the last one, from where she lies, with one completion", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  dispatched = [];
  const u = voyage.u;
  send({ type: "NAVIGATE", target: "skills" });
  send({ type: "NAVIGATE", target: "contact" });
  send({ type: "NAVIGATE", target: "skills" });
  timeline().progress(1);
  expect(state()).toBe("techExplore");
  expect(voyage.u).toBe(u);
  expect(seqDone()).toHaveLength(1);
});

test("restart mid-transition: back at the arrival, the ship where she lay, the follow view off; the old run never completes", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  send({ type: "NAVIGATE", target: "contact" });
  const old = timeline();
  old.progress(0.4);
  send({ type: "RESTART" });
  expect(state()).toBe("arrival");
  expect([voyage.u, rig.follow, constellation.depart]).toEqual([0, 0, 0]);
  const before = seqDone().length;
  old.progress(1); // a late completion of the killed run
  expect(seqDone()).toHaveLength(before);
});

test("the journey film: a shot per achievement while she cruises on, advancing by itself unless paused", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  expect(useExp.getState().state).toEqual({ name: "voyage", milestone: journey[0].id });
  expect(rig.shot).toBe(0);
  const shot = timeline();
  const u = voyage.u;
  shot.time(SHOT_SECONDS / 2);
  expect(voyage.u).toBeGreaterThan(u); // cruising on, bow first
  shot.time(SHOT_SECONDS + 0.01); // the end of the shot: on to the next achievement and the next shot
  expect(useExp.getState().state).toEqual({ name: "voyage", milestone: journey[1].id });
  expect(rig.shot).toBe(1);
  // Paused: the shot ends and she coasts to a stop on it; playing again moves straight on.
  setJourneyPaused(true);
  timeline().progress(1);
  expect(useExp.getState().state).toEqual({ name: "voyage", milestone: journey[1].id });
  expect(voyage.u).toBeLessThanOrEqual(JOURNEY_END_U);
  setJourneyPaused(false);
  expect(useExp.getState().state).toEqual({ name: "voyage", milestone: journey[2].id });
  // The last entry: she comes to rest within its shot and lies still; nothing advances.
  send({ type: "SELECT", id: journey.at(-1)!.id });
  const last = timeline();
  const at = (t: number) => (last.time(t), voyage.u);
  expect(at(SHOT_SECONDS - 1)).toBeLessThan(at(SHOT_SECONDS - 0.5)); // still sailing through the last shot
  const end = last.duration();
  expect(end).toBeGreaterThan(SHOT_SECONDS); // then slowing to rest just after it
  expect(end).toBeLessThan(SHOT_SECONDS + 5);
  expect((at(end) - at(end - 0.05)) * ROUTE_LENGTH).toBeLessThan(0.01); // at rest by the end
  const still = at(end);
  gsap.globalTimeline.totalTime(gsap.globalTimeline.totalTime() + 600);
  expect(voyage.u).toBe(still); // and stays so
  expect(useExp.getState().state).toEqual({ name: "voyage", milestone: journey.at(-1)!.id });
});

test("leaving the journey glides back round the ship to the follow view (no cut)", () => {
  send({ type: "SET_SAIL" });
  skipSequence();
  send({ type: "NAVIGATE", target: "contact" });
  expect([rig.shot, rig.glide]).toEqual([-1, 0]); // the follow view is the glide's goal
  const tl = timeline();
  tl.time(1.25);
  expect(rig.glide).toBeGreaterThan(0);
  expect(rig.glide).toBeLessThan(1);
  tl.progress(1);
  expect(rig.glide).toBe(1);
  expect(state()).toBe("contact");
});

/** To the last journey screen, she at rest on it (as after the film). */
function toLastScreen() {
  send({ type: "SET_SAIL" });
  skipSequence();
  send({ type: "SELECT", id: journey.at(-1)!.id });
  const run = timeline();
  run.progress(1);
  return run;
}

const here = () => (voyage.course ? voyage.course.pose(voyage.p) : routePose(voyage.u));

test("PROJECTS →: her one arrival: she departs, the mist carries her on, she comes in and lies alongside the berth", () => {
  toLastScreen();
  send({ type: "NAVIGATE", target: "projects" });
  expect(state()).toBe("docking");
  const run = timeline();
  send({ type: "NAVIGATE", target: "projects" }); // a second click: no second arrival
  expect(timeline()).toBe(run);
  const start = here();
  // Departure: she gathers way from where she lay (no jump), the mist still clear.
  const at = (t: number) => (run.time(t), here());
  const a = at(2);
  expect(Math.hypot(a.x - start.x, a.z - start.z)).toBeLessThan(40);
  expect(revealUi.mist).toBe(0);
  // The mist closes, and under it she is carried on; it clears on the approach.
  run.time(ARRIVAL.departure + 0.38);
  expect(revealUi.mist).toBeGreaterThan(0.9);
  run.time(ARRIVAL.departure + 3);
  expect(revealUi.mist).toBe(0);
  // The approach: slowing to rest at the berth.
  const step = (t: number) => {
    const p = at(t);
    const q = at(t + 0.5);
    return Math.hypot(q.x - p.x, q.z - p.z);
  };
  expect(step(ARRIVAL.departure + 10)).toBeLessThan(step(ARRIVAL.departure + 3));
  run.progress(1);
  const [bx, bz] = islandToWorld(...island.harbour.berth);
  expect(Math.hypot(here().x - bx, here().z - bz)).toBeLessThan(0.5);
  expect(state()).toBe("island");
  expect(seqDone().filter((e) => e.seq === "docking")).toHaveLength(1);
});

test("skipping the arrival lands her at the berth, the mist gone, with one completion", () => {
  toLastScreen();
  send({ type: "NAVIGATE", target: "projects" });
  skipSequence();
  const [bx, bz] = islandToWorld(...island.harbour.berth);
  expect(Math.hypot(here().x - bx, here().z - bz)).toBeLessThan(0.5);
  expect(revealUi.mist).toBe(0);
  expect(state()).toBe("island");
  expect(seqDone().filter((e) => e.seq === "docking")).toHaveLength(1);
});

test("docked, she lies still for good: districts, checkpoints, back, the menu and ten minutes never move her", () => {
  toLastScreen();
  send({ type: "NAVIGATE", target: "projects" });
  skipSequence();
  const still = { ...here() };
  const check = () => {
    expect(here().x).toBe(still.x);
    expect(here().z).toBe(still.z);
    expect(gsap.getTweensOf(voyage)).toHaveLength(0); // nothing is driving her
  };
  for (const d of island.districts) {
    send({ type: "SELECT", id: d.project });
    expect(state()).toBe("district");
    timeline().progress(1);
    for (const cp of d.checkpoints) {
      send({ type: "SELECT", id: cp.id });
      expect(useExp.getState().state).toEqual({ name: "checkpoint", district: d.project, id: cp.id });
      timeline().progress(1);
      check();
    }
    send({ type: "CLOSE" });
    send({ type: "CLOSE" });
    expect(state()).toBe("island");
  }
  gsap.globalTimeline.totalTime(gsap.globalTimeline.totalTime() + 600);
  for (const target of ["skills", "journey", "projects"] as const) {
    send({ type: "NAVIGATE", target });
    skipSequence();
    check();
  }
  // Projects again once docked: the camera alone (no second voyage), straight to the overview.
  expect(state()).toBe("island");
  expect(seqDone().filter((e) => e.seq === "docking")).toHaveLength(2);
  check();
});
