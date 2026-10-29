import { journey } from "@/content/journey";
import { expect, test } from "vitest";
import { initialState, transition, type ExpEvent, type ExpState } from "./machine";

const done = (seq: ExpState["name"]): ExpEvent => ({ type: "SEQ_DONE", seq, runId: 1 });
const run = (events: ExpEvent[], from: ExpState = initialState) => events.reduce(transition, from);

test("happy path from loading to the helm, then on from the skills station to contact", () => {
  const atHelm = run([{ type: "LOADED" }, { type: "BEGIN_VOYAGE" }, done("enteringHelm")]);
  expect(atHelm).toEqual({ name: "intro" });
  const skills = run([{ type: "REVEAL_START" }, done("sailReveal")], atHelm);
  expect(skills).toEqual({ name: "techExplore" });
  // The skills station is also reached by navigation from the helm.
  expect(run([{ type: "NAVIGATE", target: "skills" }, done("travelling")], atHelm)).toEqual(skills);
  const s = run(
    [
      { type: "SET_SAIL" },
      done("departing"), // → voyage
      { type: "NEXT" },
      done("docking"), // docking → port
      { type: "NEXT" },
      done("contactApproach"), // → contact
    ],
    skills,
  );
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

  const travelling = run([{ type: "LOADED" }, { type: "NAVIGATE", target: "projects" }]);
  const retargeted = transition(travelling, { type: "NAVIGATE", target: "contact" });
  expect(retargeted).toEqual({ name: "travelling", target: "contact" });
  expect(transition(retargeted, done("travelling"))).toEqual({ name: "contact" });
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

test("Next / Previous sail to a milestone and open it on arrival; a milestone elsewhere than the journey is ignored", () => {
  const at = { name: "voyage", milestone: journey[0].id } as const;
  const next = transition(at, { type: "NAVIGATE", target: "journey", milestone: journey[1].id });
  expect(next).toEqual({ name: "travelling", target: "journey", milestone: journey[1].id });
  expect(transition(next, { type: "SEQ_DONE", seq: "travelling", runId: 1 })).toEqual({
    name: "voyage",
    milestone: journey[1].id,
  });
  expect(transition(at, { type: "NAVIGATE", target: "projects", milestone: journey[1].id })).toEqual({
    name: "travelling",
    target: "projects",
  });
  // Set Sail lands at the first milestone.
  expect(transition({ name: "departing" }, { type: "SEQ_DONE", seq: "departing", runId: 1 })).toEqual(at);
  // Closing the panel keeps the ship where she is.
  expect(transition(at, { type: "CLOSE" })).toEqual({ name: "voyage" });
});

test("a new destination is accepted mid-departure (Phase 4), and the arrival at a station follows the target", () => {
  const departing = transition({ name: "techExplore" }, { type: "SET_SAIL" });
  expect(departing).toEqual({ name: "departing" });
  const travelling = transition(departing, { type: "NAVIGATE", target: "projects" });
  expect(travelling).toEqual({ name: "travelling", target: "projects" });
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
