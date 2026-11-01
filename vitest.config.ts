import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // tests/e2e is Playwright's. PERF=1 runs only the wall-clock benchmarks (*.perf.ts), one file at a time, in their
  // own process after the unit suite (`npm test`), so no other test worker shares the CPU while they time.
  test: process.env.PERF
    ? { include: ["src/**/*.perf.ts"], fileParallelism: false, silent: false }
    : { include: ["src/**/*.test.ts"] },
});
