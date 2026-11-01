import { expect, test } from "@playwright/test";

// ?step=1 pins the high profile's sea with its 2048 shadow map: the 4096 map of step 0 renders too slowly on the
// software GL these tests run on (scene load alone neared the 60 s timeout).

test("arrival shows only the ship and Begin Voyage, which glides to the helm and rests there", async ({
  page,
}) => {
  await page.goto("/?test=fast&step=1");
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

test("skip completes the cinematic immediately, and only then the intro appears and takes focus", async ({
  page,
}) => {
  await page.goto("/?step=1"); // normal speed
  const intro = page.getByRole("region", { name: "Kaushal Reddy" });
  await page.getByRole("button", { name: "Begin Voyage" }).click();
  await expect(page.locator("[data-exp-state]")).toHaveAttribute("data-exp-state", "enteringHelm");
  await expect(intro).toHaveCount(0);
  const title = page.locator("p[aria-hidden]", { hasText: "Welcome aboard" }); // the big title over the glide
  await expect(title).toBeAttached();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.locator("[data-exp-state]")).toHaveAttribute("data-exp-state", "intro");
  await expect(intro).toBeVisible();
  await expect(intro).toBeFocused();
  await expect(title).toHaveCount(0);
  await expect(intro.getByRole("link", { name: /View résumé/ })).toHaveAttribute("href", "/resume.pdf");
});

test("lite page renders without 3D", async ({ page }) => {
  await page.goto("/lite");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("the collapsed menu is keyboard accessible and jumps to a station", async ({ page }) => {
  test.slow(); // Phase 4: the menu now sails there, and the follow view is heavy on software WebGL
  await page.goto("/?test=fast&step=1");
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
  await expect(state).toHaveAttribute("data-exp-state", "contact", { timeout: 240_000 });
});

test("mute persists across reloads", async ({ page }) => {
  await page.goto("/?step=1");
  const mute = page.getByRole("button", { name: "Mute sound" });
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: "Mute sound" })).toHaveAttribute("aria-pressed", "true");
});

test("a failed scene load offers Retry and the text version, and Retry recovers", async ({ page }) => {
  await page.route("**/models/ship-pinnace.glb", (route) => route.abort());
  await page.goto("/?step=1");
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

test("lite credits every CC-BY model", async ({ page }) => {
  await page.goto("/lite");
  const credits = page.locator("footer");
  await expect(credits).toContainText("Ship steering wheel. Helm");
  await expect(credits.getByRole("link", { name: "aryan_yadav" })).toHaveAttribute(
    "href",
    "https://sketchfab.com/aryan_yadav",
  );
  await expect(credits.getByRole("link", { name: "CC BY 4.0" })).toHaveCount(11);
  for (const title of ["Japanese Temple", "Japanese Torii Gate", "Sakura Tree 01", "Coconut Palm"])
    await expect(credits).toContainText(title);
});

test("Begin Voyage text meets WCAG AA contrast against its own background (worst case: black scene behind)", async ({
  page,
}) => {
  await page.goto("/?step=1");
  const button = page.getByRole("button", { name: "Begin Voyage" });
  // Resolve the computed colours (Tailwind 4 emits oklab) by painting them, background over black, on a canvas.
  const [fg, bg] = await button.evaluate((el) => {
    const s = getComputedStyle(el);
    const ctx = document.createElement("canvas").getContext("2d")!;
    const px = (fill: string) => {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    };
    return [px(s.color), px(s.backgroundColor)];
  });
  const lum = (c: number[]) =>
    c
      .map((v) => v / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const L1 = lum(bg);
  const L2 = lum(fg);
  expect((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)).toBeGreaterThanOrEqual(4.5);
});

test("loading screen is in the server HTML, shows progress, then gets out of the way on arrival", async ({
  page,
}) => {
  const html = await (await page.request.get("/")).text();
  expect(html).toContain('aria-label="Loading the 3D voyage"');
  // Slow the ship download so the progress state is observable.
  await page.route("**/models/ship-pinnace.glb", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.goto("/?step=1");
  const bar = page.getByRole("progressbar", { name: "Loading the 3D voyage" });
  await expect(bar).toBeVisible();
  await expect(page.locator("[data-exp-state]")).toHaveAttribute("data-exp-state", "arrival", {
    timeout: 120_000,
  });
  await expect(bar).toBeHidden();
  await page.getByRole("button", { name: "Begin Voyage" }).click(); // the faded overlay must not block clicks
});
