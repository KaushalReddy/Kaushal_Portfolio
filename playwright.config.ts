import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  // The 10 MB ship plus KTX2 transcoding on software WebGL takes several seconds to reach arrival.
  // Arrival also waits for every shader to precompile (WarmUp), slow on software WebGL. Phase 6's project island (its
  // terrain, models and materials, built and compiled with the scene so it is never seen popping in) adds about 30 s
  // there, so arrival takes about a minute and a frame about 1.5 s.
  expect: { timeout: 120_000 },
  timeout: 240_000,
  // One page at a time: two software-WebGL pages in parallel starve each other past the timeouts.
  workers: 1,
  use: { baseURL: "http://localhost:3100" },
  webServer: {
    command: "npm run build && npm run start -- -p 3100",
    url: "http://localhost:3100",
    // Always a fresh build and server: a leftover server on 3100 (an older build) fails the run at start instead of
    // being tested in place of the current code.
    reuseExistingServer: false,
    timeout: 240_000,
  },
  projects: [
    {
      name: "chromium",
      // Software WebGL so headless runs render the canvas.
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
      },
    },
  ],
});
