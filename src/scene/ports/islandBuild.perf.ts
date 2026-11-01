import { expect, test } from "vitest";
import { buildProjectIsland } from "./islands";

// The island is built once, behind the loading screen (Archipelago.tsx `buildIsland`): about 1.4 s alone on the
// reference Mac. Wall-clock, so it runs in its own Vitest process after the unit suite (`npm test`, PERF=1 in
// vitest.config.ts) with nothing else on the CPU: it measures the build, not the other test workers.
const BUDGET_MS = 4000;

test(`the island builds within the loading screen's budget (${BUDGET_MS} ms)`, () => {
  const started = performance.now();
  buildProjectIsland();
  const ms = performance.now() - started;
  console.log(`island build: ${ms.toFixed(0)} ms (budget ${BUDGET_MS} ms)`);
  expect(ms, `island build took ${ms.toFixed(0)} ms, budget ${BUDGET_MS} ms`).toBeLessThan(BUDGET_MS);
}, 120_000); // so a slow build fails on the budget, with its time, not on Vitest's 5 s default timeout
