import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // tests/e2e is Playwright's.
  test: { include: ["src/**/*.test.ts"] },
});
