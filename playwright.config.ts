import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  // The 10 MB ship plus KTX2 transcoding on software WebGL takes several seconds to reach arrival.
  // Arrival also waits for every shader to precompile (WarmUp), slow on software WebGL.
  expect: { timeout: 60_000 },
  timeout: 120_000,
  // One page at a time: two software-WebGL pages in parallel starve each other past the timeouts.
  workers: 1,
  use: { baseURL: "http://localhost:3100" },
  webServer: {
    command: "npm run build && npm run start -- -p 3100",
    url: "http://localhost:3100",
    reuseExistingServer: !process.env.CI,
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
