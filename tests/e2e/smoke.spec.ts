import { expect, test } from "@playwright/test";

test("arrival shows only the ship and Begin Voyage, which glides to the helm and rests there", async ({
  page,
}) => {
  await page.goto("/?test=fast");
  // The name is kept for screen readers, search and the tab title, but not shown.
  await expect(page.getByRole("heading", { level: 1, name: "Kaushal Reddy" })).toBeAttached();
  await expect(page).toHaveTitle(/Kaushal Reddy/);
  const state = page.locator("[data-exp-state]");
  await expect(state).toHaveAttribute("data-exp-state", "arrival");
  // Only Begin Voyage plus the two corner icons (sound, menu).
  await expect(page.getByRole("button").filter({ visible: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Begin Voyage" }).click();
  await expect(state).toHaveAttribute("data-exp-state", "intro");
});

test("skip completes the cinematic immediately", async ({ page }) => {
  await page.goto("/"); // normal speed
  await page.getByRole("button", { name: "Begin Voyage" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.locator("[data-exp-state]")).toHaveAttribute("data-exp-state", "intro");
});

test("lite page renders without 3D", async ({ page }) => {
  await page.goto("/lite");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("the collapsed menu is keyboard accessible and jumps to a station", async ({ page }) => {
  await page.goto("/?test=fast");
  const state = page.locator("[data-exp-state]");
  await expect(state).toHaveAttribute("data-exp-state", "arrival");
  const menu = page.getByRole("button", { name: "Menu" });
  const textVersion = page.getByRole("link", { name: "Text version" });
  await menu.click();
  await expect(textVersion).toHaveAttribute("href", "/lite");
  await page.keyboard.press("Escape"); // closes the menu and returns focus to its button
  await expect(textVersion).toBeHidden();
  await expect(menu).toBeFocused();
  await page.keyboard.press("Enter"); // reopens from the keyboard
  await page.getByRole("button", { name: "Contact" }).click();
  await expect(state).toHaveAttribute("data-exp-state", "contact");
});

test("mute persists across reloads", async ({ page }) => {
  await page.goto("/");
  const mute = page.getByRole("button", { name: "Mute sound" });
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: "Mute sound" })).toHaveAttribute("aria-pressed", "true");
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

test("lite credits the CC-BY helm model", async ({ page }) => {
  await page.goto("/lite");
  const credits = page.locator("footer");
  await expect(credits).toContainText("Ship steering wheel. Helm");
  await expect(credits.getByRole("link", { name: "aryan_yadav" })).toHaveAttribute(
    "href",
    "https://sketchfab.com/aryan_yadav",
  );
  await expect(credits.getByRole("link", { name: "CC BY 4.0" })).toBeVisible();
});
