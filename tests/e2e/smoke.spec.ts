import { expect, test } from "@playwright/test";

test("hero paints, the helm starts the camera glide, and it reaches the sail reveal", async ({ page }) => {
  await page.goto("/?test=fast");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const state = page.locator("[data-exp-state]");
  await expect(state).toHaveAttribute("data-exp-state", "arrival");
  await page.getByRole("button", { name: "Take the helm" }).click();
  await expect(state).toHaveAttribute("data-exp-state", "sailReveal");
});

test("skip completes the cinematic immediately", async ({ page }) => {
  await page.goto("/"); // normal speed
  await page.getByRole("button", { name: "Take the helm" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.locator("[data-exp-state]")).toHaveAttribute("data-exp-state", "sailReveal");
});

test("lite page renders without 3D", async ({ page }) => {
  await page.goto("/lite");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
});
