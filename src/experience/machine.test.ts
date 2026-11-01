import { journey } from "@/content/journey";
import { expect, test } from "vitest";
import { initialState, transition, type ExpEvent, type ExpState } from "./machine";

const done = (seq: ExpState["name"]): ExpEvent => ({ type: "SEQ_DONE", seq, runId: 1 });
const run = (events: ExpEvent[], from: ExpState = initialState) => events.reduce(transition, from);

test("happy path: the helm, Skills, the journey film, the island (arrival, a district, a checkpoint), the contact", () => {
  const atHelm = run([{ type: "LOADED" }, { type: "BEGIN_VOYAGE" }, done("enteringHelm")]);
  expect(atHelm).toEqual({ name: "intro" });
  const skills = run([{ type: "REVEAL_START" }, done("sailReveal")], atHelm);
  expect(skills).toEqual({ name: "techExplore" });
  // The skills station is also reached by navigation from the helm.
  expect(run([{ type: "NAVIGATE", target: "skills" }, done("travelling")], atHelm)).toEqual(skills);
  const film = run([{ type: "SET_SAIL" }, done("departing")], skills);
  expect(film).toEqual({ name: "voyage", milestone: journey[0].id });
  // The projects: the one arrival, the island, a district, a checkpoint and back; then on to the contact.
  const arriving = transition(film, { type: "NAVIGATE", target: "projects" });
  expect(arriving).toEqual({ name: "docking" });
  expect(transition(arriving, { type: "NAVIGATE", target: "projects" })).toBe(arriving); // no second arrival
  expect(transition(arriving, { type: "SELECT", id: "apex-f1" })).toBe(arriving); // nothing to choose under way
  const isl = transition(arriving, done("docking"));
  expect(isl).toEqual({ name: "island" });
  expect(transition(isl, { type: "SELECT", id: "nope" })).toBe(isl);
  // The harbour: a place to look round, with no checkpoints; Close returns to the island.
  const harbour = transition(isl, { type: "SELECT", id: "harbour" });
  expect(harbour).toEqual({ name: "district", id: "harbour" });
  expect(transition(harbour, { type: "SELECT", id: "race-control" })).toBe(harbour);
  expect(transition(harbour, { type: "CLOSE" })).toEqual(isl);
  const district = transition(isl, { type: "SELECT", id: "apex-f1" });
  expect(district).toEqual({ name: "district", id: "apex-f1" });
  const cp = transition(district, { type: "SELECT", id: "race-control" });
  expect(cp).toEqual({ name: "checkpoint", district: "apex-f1", id: "race-control" });
  expect(transition(cp, { type: "SELECT", id: "pagoda" })).toBe(cp); // another district's landmark: not from here
  expect(transition(cp, { type: "SELECT", id: "pit-wall" })).toEqual({ ...cp, id: "pit-wall" });
  expect(transition(cp, { type: "CLOSE" })).toEqual(district);
  expect(transition(district, { type: "CLOSE" })).toEqual(isl);
  expect(transition(cp, { type: "NAVIGATE", target: "projects" })).toEqual(isl); // the menu: the overview
  const s = run([{ type: "NAVIGATE", target: "contact" }, done("travelling")], cp);
  expect(s).toEqual({ name: "contact" });
});

test("the sail reveal starts only from the intro, once", () => {
  const helm = run([{ type: "LOADED" }, { type: "BEGIN_VOYAGE" }]);
  expect(transition(helm, { type: "REVEAL_START" })).toBe(helm); // scrolling during the glide does nothing
  const reveal = run([done("enteringHelm"), { type: "REVEAL_START" }], helm);
  expect(reveal).toEqual({ name: "sailReveal" });
  expect(transition(reveal, { type: "REVEAL_START" })).toBe(reveal);
  expect(transition(reveal, { type: "RESTART" })).toEqual({ name: "arrival" });
});

test("repeated Begin Voyage clicks are ignored once the helm sequence started", () => {
  const helm = run([{ type: "LOADED" }, { type: "BEGIN_VOYAGE" }]);
  expect(transition(helm, { type: "BEGIN_VOYAGE" })).toBe(helm);
});

test("invalid events return the same object", () => {
  const arrival = run([{ type: "LOADED" }]);
  expect(transition(arrival, { type: "SET_SAIL" })).toBe(arrival);
  expect(transition(arrival, done("arrival"))).toBe(arrival);
});

test("SEQ_DONE is accepted only for the current state's sequence", () => {
  const helm = run([{ type: "LOADED" }, { type: "BEGIN_VOYAGE" }]);
  expect(transition(helm, done("docking"))).toBe(helm);
  // A late enteringHelm completion after a restart must not advance arrival.
  expect(transition(transition(helm, { type: "RESTART" }), done("enteringHelm"))).toEqual({
    name: "arrival",
  });
});

test("navigation cannot interrupt a cinematic but replaces an in-flight travel target", () => {
  const helm = run([{ type: "LOADED" }, { type: "BEGIN_VOYAGE" }]);
  expect(transition(helm, { type: "NAVIGATE", target: "projects" })).toBe(helm);

  const travelling = run([{ type: "LOADED" }, { type: "NAVIGATE", target: "journey" }]);
  const retargeted = transition(travelling, { type: "NAVIGATE", target: "contact" });
  expect(retargeted).toEqual({ name: "travelling", target: "contact" });
  expect(transition(retargeted, done("travelling"))).toEqual({ name: "contact" });
});

test("Projects: the one arrival from anywhere, then the island, where nothing sails her", () => {
  for (const from of [
    { name: "voyage", milestone: journey.at(-1)!.id },
    { name: "techExplore" },
    { name: "travelling", target: "contact" },
  ] as const) {
    expect(transition(from, { type: "NAVIGATE", target: "projects" })).toEqual({ name: "docking" });
  }
  const isl = { name: "island" } as const;
  expect(transition(isl, { type: "NAVIGATE", target: "projects" })).toBe(isl);
  for (const e of [{ type: "NEXT" }, { type: "SET_SAIL" }, { type: "SKIP" }, { type: "CLOSE" }] as const)
    expect(transition(isl, e)).toBe(isl);
  expect(transition(isl, { type: "NAVIGATE", target: "journey" })).toEqual({
    name: "travelling",
    target: "journey",
  });
});

test("selection and close inside exploration states", () => {
  const tech = run([{ type: "LOADED" }, { type: "NAVIGATE", target: "skills" }, done("travelling")]);
  expect(transition(tech, { type: "SELECT", id: "react" })).toEqual({
    name: "techExplore",
    selected: "react",
  });
  expect(run([{ type: "SELECT", id: "react" }, { type: "CLOSE" }], tech)).toEqual({ name: "techExplore" });
});

test("restart and error recovery", () => {
  expect(run([{ type: "LOADED" }, { type: "BEGIN_VOYAGE" }, { type: "RESTART" }])).toEqual({
    name: "arrival",
  });
  expect(run([{ type: "FAILED" }, { type: "RETRY" }])).toEqual({ name: "loading" });
  expect(run([{ type: "NO_WEBGL" }, { type: "RESTART" }])).toEqual({ name: "fallback" });
});

test("a canvas failure from any running state goes to error, and retry reloads", () => {
  const helm = run([{ type: "LOADED" }, { type: "BEGIN_VOYAGE" }]);
  const error = transition(helm, { type: "FAILED" });
  expect(error).toEqual({ name: "error" });
  expect(transition(error, { type: "FAILED" })).toBe(error);
  expect(transition(error, { type: "RETRY" })).toEqual({ name: "loading" });
  const fallback = run([{ type: "NO_WEBGL" }]);
  expect(transition(fallback, { type: "FAILED" })).toBe(fallback);
});

test("the glide rests in intro, where navigation works again (it is ignored mid-glide)", () => {
  const gliding = run([{ type: "LOADED" }, { type: "BEGIN_VOYAGE" }]);
  expect(transition(gliding, { type: "NAVIGATE", target: "contact" })).toBe(gliding);
  const intro = transition(gliding, done("enteringHelm"));
  expect(transition(intro, { type: "NAVIGATE", target: "contact" })).toEqual({
    name: "travelling",
    target: "contact",
  });
});

test("the journey plays its achievements: Set Sail and the menu land on the first; Previous / Next select another", () => {
  const first = { name: "voyage", milestone: journey[0].id } as const;
  expect(transition({ name: "departing" }, { type: "SEQ_DONE", seq: "departing", runId: 1 })).toEqual(first);
  const sailing = transition(first, { type: "NAVIGATE", target: "journey" });
  expect(transition(sailing, { type: "SEQ_DONE", seq: "travelling", runId: 1 })).toEqual(first);
  expect(transition(first, { type: "SELECT", id: journey[1].id })).toEqual({
    name: "voyage",
    milestone: journey[1].id,
  });
});

test("a new destination is accepted mid-departure (Phase 4), and the arrival at a station follows the target", () => {
  const departing = transition({ name: "techExplore" }, { type: "SET_SAIL" });
  expect(departing).toEqual({ name: "departing" });
  const travelling = transition(departing, { type: "NAVIGATE", target: "contact" });
  expect(travelling).toEqual({ name: "travelling", target: "contact" });
  // Retargeting mid-passage gives a new state object (the director starts afresh from where the ship is).
  const retarget = transition(travelling, { type: "NAVIGATE", target: "journey" });
  expect(retarget).toEqual({ name: "travelling", target: "journey" });
  expect(retarget).not.toBe(travelling);
  // The journey station opens at its first milestone.
  expect(transition(retarget, { type: "SEQ_DONE", seq: "travelling", runId: 1 })).toEqual({
    name: "voyage",
    milestone: journey[0].id,
  });
  // Set Sail is ignored once under way.
  expect(transition(departing, { type: "SET_SAIL" })).toBe(departing);
});
