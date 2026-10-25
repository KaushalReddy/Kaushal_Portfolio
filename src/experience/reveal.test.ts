import { expect, test } from "vitest";
import { REVEAL_INPUT, createRevealInput } from "./reveal";

const H = 800;

test("nothing counts before enabling (scrolling during the glide does nothing)", () => {
  const r = createRevealInput();
  expect(r.input(100, "wheel", H, 5000)).toBeNull();
  expect(r.target).toBe(0);
});

test("momentum guard: input within 400 ms of enabling is ignored, after it counts", () => {
  const r = createRevealInput();
  r.enable(1000);
  expect(r.input(100, "wheel", H, 1000)).toBeNull();
  expect(r.input(100, "wheel", H, 1000 + REVEAL_INPUT.guardMs - 1)).toBeNull();
  expect(r.input(100, "wheel", H, 1000 + REVEAL_INPUT.guardMs)).toBeGreaterThan(0);
});

test("wheel steps are clamped, so a flick cannot run the whole reveal; scrolling back reverses", () => {
  const r = createRevealInput();
  r.enable(0);
  r.input(5000, "wheel", H, 500);
  expect(r.target).toBeCloseTo(REVEAL_INPUT.maxWheelStep / REVEAL_INPUT.wheelLength);
  r.input(-5000, "wheel", H, 600);
  expect(r.target).toBe(0); // never below 0
});

test("a full-length swipe runs the reveal; reaching the end commits it and later input is ignored", () => {
  const r = createRevealInput();
  r.enable(0);
  expect(r.input(REVEAL_INPUT.touchLength * H * 0.5, "touch", H, 500)).toBeCloseTo(0.5);
  expect(r.input(REVEAL_INPUT.touchLength * H, "touch", H, 600)).toBe(1);
  expect(r.committed).toBe(true);
  expect(r.input(-H, "touch", H, 700)).toBeNull();
});

test("past 85%, a 1 s pause commits (once); below it, pausing never does", () => {
  const r = createRevealInput();
  r.enable(0);
  r.input(0.8 * REVEAL_INPUT.touchLength * H, "touch", H, 500);
  expect(r.shouldCommit(5000)).toBe(false);
  r.input(0.1 * REVEAL_INPUT.touchLength * H, "touch", H, 5100);
  expect(r.shouldCommit(5100 + REVEAL_INPUT.commitIdleMs - 1)).toBe(false);
  expect(r.shouldCommit(5100 + REVEAL_INPUT.commitIdleMs)).toBe(true);
  expect(r.shouldCommit(9000)).toBe(false);
});

test("re-enabling (a new visit to the helm) starts from zero", () => {
  const r = createRevealInput();
  r.enable(0);
  r.input(H, "touch", H, 500);
  r.commit();
  r.enable(10_000);
  expect([r.target, r.committed]).toEqual([0, false]);
});

test("a touch starts the reveal only after a deliberate upward swipe; wobble and downward drags never do", () => {
  const input = createRevealInput();
  const H = 844; // a phone's height: the dead zone is 6 % ≈ 50 px
  input.enable(0);
  const t = REVEAL_INPUT.guardMs + 1;
  // A finger resting on the glass and wobbling a few px up and down never starts it.
  for (let i = 0; i < 50; i++) expect(input.input(i % 2 ? 6 : -6, "touch", H, t)).toBeNull();
  // Dragging down first does not bank anything for later.
  expect(input.input(-200, "touch", H, t)).toBeNull();
  expect(input.input(40, "touch", H, t)).toBeNull();
  // Past the dead zone it starts, counting the whole swipe so far (no lost distance).
  const started = input.input(20, "touch", H, t);
  expect(started).toBeCloseTo(60 / (REVEAL_INPUT.touchLength * H), 6);
  // From then on every px counts, both ways.
  expect(input.input(-10, "touch", H, t)).toBeCloseTo(50 / (REVEAL_INPUT.touchLength * H), 6);
  // The wheel has no dead zone: one notch moves it.
  input.enable(0);
  expect(input.input(100, "wheel", H, t)).toBeGreaterThan(0);
});
