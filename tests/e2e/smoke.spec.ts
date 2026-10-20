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

test("nav jumps to a station from arrival", async ({ page }) => {
  await page.goto("/?test=fast");
  const state = page.locator("[data-exp-state]");
  await expect(state).toHaveAttribute("data-exp-state", "arrival");
  await page.getByRole("navigation").getByRole("button", { name: "Contact" }).click();
  await expect(state).toHaveAttribute("data-exp-state", "contact");
  await expect(page.getByRole("navigation").getByRole("link", { name: "Text version" })).toHaveAttribute(
    "href",
    "/lite",
  );
});

test("mute persists across reloads", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sound on" }).click();
  await expect(page.getByRole("button", { name: "Sound off" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Sound off" })).toBeVisible();
});

test("a failed scene load offers Retry and the text version, and Retry recovers", async ({ page }) => {
  await page.route("**/models/ship-pinnace.glb", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("link", { name: "View the text version" })).toHaveAttribute("href", "/lite");
  await page.unroute("**/models/ship-pinnace.glb");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator("[data-exp-state]")).toHaveAttribute("data-exp-state", "arrival");
});

test("lite page has every section and never renders unconfirmed (null) content", async ({ page }) => {
  await page.goto("/lite");
  for (const name of ["Skills", "Journey", "Projects", "Contact"])
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "APEX F1" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("null");
  await expect(page.locator("main")).not.toContainText("undefined");
});
