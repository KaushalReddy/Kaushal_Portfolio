import { expect, test } from "vitest";
import { ADAPTIVE, GOVERNOR, HIGH, QualityGovernor, STEPS } from "./quality";

/** Feeds one fps sample per second from t0; returns the step after each sample. */
function run(g: QualityGovernor, fps: number[], t0: number, hold = false) {
  return fps.map((f, i) => g.sample(f, t0 + i, hold));
}

test("startup hitches inside the settle window are ignored", () => {
  const g = new QualityGovernor(HIGH, 0);
  run(g, [5, 5, 5, 5], 0);
  expect(g.step).toBe(HIGH);
});

test("a single slow burst after settling does not downgrade", () => {
  const g = new QualityGovernor(HIGH, 0);
  run(g, [60, 20, 20, 60, 20, 60, 60], GOVERNOR.settleSeconds);
  expect(g.step).toBe(HIGH);
});

test("a sustained drop steps down one level at a time, settling between steps", () => {
  const g = new QualityGovernor(HIGH, 0);
  const t = GOVERNOR.settleSeconds;
  const steps = run(g, Array(GOVERNOR.declineSamples).fill(30), t);
  expect(steps.at(-1)).toBe(HIGH + 1);
  // Right after a step change the governor waits again instead of cascading straight to the bottom.
  run(g, [30, 30], t + GOVERNOR.declineSamples);
  expect(g.step).toBe(HIGH + 1);
  run(g, Array(GOVERNOR.declineSamples).fill(30), t + GOVERNOR.declineSamples + GOVERNOR.settleSeconds);
  expect(g.step).toBe(HIGH + 2);
});

test("recovery steps back up, with hysteresis", () => {
  const g = new QualityGovernor(HIGH + 2, 0);
  const t = GOVERNOR.settleSeconds;
  run(g, Array(GOVERNOR.inclineSamples - 1).fill(60), t);
  expect(g.step).toBe(HIGH + 2); // not yet: needs a longer run of good samples than a decline does
  run(g, [60], t + GOVERNOR.inclineSamples - 1);
  expect(g.step).toBe(HIGH + 1);
  // fps between the thresholds holds the current step either way.
  run(g, Array(30).fill(50), t + 40);
  expect(g.step).toBe(HIGH + 1);
});

test("an upgrade that fails immediately is not retried right away (backoff)", () => {
  const g = new QualityGovernor(HIGH + 1, 0);
  let t = GOVERNOR.settleSeconds;
  run(g, Array(GOVERNOR.inclineSamples).fill(60), t);
  expect(g.step).toBe(HIGH);
  t += GOVERNOR.inclineSamples + GOVERNOR.settleSeconds;
  run(g, Array(GOVERNOR.declineSamples).fill(30), t);
  expect(g.step).toBe(HIGH + 1);
  t += GOVERNOR.declineSamples + GOVERNOR.settleSeconds;
  run(g, Array(GOVERNOR.inclineSamples).fill(60), t);
  expect(g.step).toBe(HIGH + 1); // still backing off
});

test("the switch to the Gerstner ocean waits while the caller holds model switches", () => {
  const last = ADAPTIVE - 1;
  expect(STEPS[last].ocean).toBe("fft");
  expect(STEPS[ADAPTIVE].ocean).toBe("gerstner");
  const g = new QualityGovernor(last, 0);
  run(g, Array(10).fill(20), GOVERNOR.settleSeconds, true);
  expect(g.step).toBe(last);
  run(g, Array(GOVERNOR.declineSamples).fill(20), 40, false);
  expect(g.step).toBe(ADAPTIVE);
});

test("shadows are on at every step of the ladder (only their resolution and redraw rate drop)", () => {
  for (const step of STEPS) expect([4096, 2048, 1024]).toContain(step.shadowMap);
  expect(STEPS[HIGH].shadowMap).toBe(4096);
  expect(STEPS[HIGH].shadowEveryOther).toBe(false);
});

test("no step changes while a cinematic plays, nor for a few seconds after it ends", () => {
  for (const [start, fps] of [
    [HIGH, 20], // would decline
    [ADAPTIVE, 60], // would recover
  ] as const) {
    const g = new QualityGovernor(start, 0);
    let t = GOVERNOR.settleSeconds;
    for (let i = 0; i < 60; i++) expect(g.sample(fps, t++, false, true)).toBe(start); // a minute-long cinematic
    for (let i = 0; i < GOVERNOR.cinematicDeferSeconds; i++) expect(g.sample(fps, t++)).toBe(start);
    // Afterwards the governor reacts as usual.
    for (let i = 0; i < 20; i++) g.sample(fps, t++);
    expect(g.step).not.toBe(start);
  }
});

test("an upgrade that fails long after it was made still backs off, and a step that keeps failing is dropped", () => {
  // The soak-test pattern: step 1 holds for a minute, then dips below the decline threshold; step 2 is always healthy.
  const g = new QualityGovernor(HIGH + 2, 0);
  const changes: number[] = [];
  let last = g.step;
  for (let t = GOVERNOR.settleSeconds; t < GOVERNOR.settleSeconds + 75 * 20; t++) {
    const phase = (t - GOVERNOR.settleSeconds) % 75;
    const fps = g.step >= HIGH + 2 ? 60 : phase < 10 ? 60 : phase < 70 ? 50 : 38;
    g.sample(fps, t);
    if (g.step !== last) changes.push((last = g.step));
  }
  // Without the fix this flips 1 ↔ 2 every cycle (~40 changes); now step 1 is retried at most maxFailures times.
  expect(changes.length).toBeLessThanOrEqual(2 * GOVERNOR.maxFailures);
  expect(g.step).toBe(HIGH + 2);
});
