import { test } from "node:test";
import assert from "node:assert/strict";
import { initialState, transition, type ExpEvent, type ExpState } from "./machine.ts";

const run = (events: ExpEvent[], from: ExpState = initialState) => events.reduce(transition, from);

test("happy path from loading to contact", () => {
  const s = run([
    { type: "LOADED" },
    { type: "WHEEL" },
    { type: "SEQ_DONE" }, // helm → sailReveal
    { type: "SEQ_DONE" }, // → techExplore
    { type: "SET_SAIL" },
    { type: "SEQ_DONE" }, // → voyage
    { type: "NEXT" },
    { type: "SEQ_DONE" }, // docking → port
    { type: "NEXT" },
    { type: "SEQ_DONE" }, // → contact
  ]);
  assert.deepEqual(s, { name: "contact" });
});

test("repeated wheel clicks are ignored once the helm sequence started", () => {
  const helm = run([{ type: "LOADED" }, { type: "WHEEL" }]);
  assert.equal(transition(helm, { type: "WHEEL" }), helm);
});

test("invalid events return the same object", () => {
  const arrival = run([{ type: "LOADED" }]);
  assert.equal(transition(arrival, { type: "SET_SAIL" }), arrival);
  assert.equal(transition(arrival, { type: "SEQ_DONE" }), arrival);
});

test("navigation cannot interrupt a cinematic but replaces an in-flight travel target", () => {
  const helm = run([{ type: "LOADED" }, { type: "WHEEL" }]);
  assert.equal(transition(helm, { type: "NAVIGATE", target: "projects" }), helm);

  const travelling = run([{ type: "LOADED" }, { type: "NAVIGATE", target: "projects" }]);
  const retargeted = transition(travelling, { type: "NAVIGATE", target: "contact" });
  assert.deepEqual(retargeted, { name: "travelling", target: "contact" });
  assert.deepEqual(transition(retargeted, { type: "SEQ_DONE" }), { name: "contact" });
});

test("selection and close inside exploration states", () => {
  const tech = run([{ type: "LOADED" }, { type: "NAVIGATE", target: "skills" }, { type: "SEQ_DONE" }]);
  assert.deepEqual(transition(tech, { type: "SELECT", id: "react" }), { name: "techExplore", selected: "react" });
  assert.deepEqual(run([{ type: "SELECT", id: "react" }, { type: "CLOSE" }], tech), { name: "techExplore" });
});

test("restart and error recovery", () => {
  assert.deepEqual(run([{ type: "LOADED" }, { type: "WHEEL" }, { type: "RESTART" }]), { name: "arrival" });
  assert.deepEqual(run([{ type: "FAILED" }, { type: "RETRY" }]), { name: "loading" });
  assert.deepEqual(run([{ type: "NO_WEBGL" }, { type: "RESTART" }]), { name: "fallback" });
});
