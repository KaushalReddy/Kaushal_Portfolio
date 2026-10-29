import { expect, test, type Page } from "@playwright/test";

// Phase 4: Set Sail, the voyage and travel between stations (docs/PLAN.md Phase 4 gate: nav works from every state).
// Small viewport and ?step=1 as in the other specs: software WebGL is slow at full size; ?test=fast runs timelines 50×.
test.use({ viewport: { width: 640, height: 400 } });

const state = (page: Page) => page.locator("[data-exp-state]");
/**
 * The voyage's follow view (a wide sea to the horizon, with the wake) is the heaviest view on software WebGL, and GSAP's
 * lag smoothing advances timelines only a little per very slow frame: allow passages longer than the default 60 s.
 */
const PASSAGE = { timeout: 240_000 };

async function toConstellation(page: Page) {
  await page.goto("/?test=fast&step=1");
  await page.getByRole("button", { name: "Begin Voyage" }).click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "intro");
  await page.getByRole("button", { name: /unfurl the sail/ }).click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "techExplore", PASSAGE);
}

async function navigate(page: Page, station: string) {
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: station, exact: true }).click();
}

test("Set Sail starts the voyage; the menu sails between stations, the latest choice wins, and Skills brings the constellation back", async ({
  page,
}) => {
  test.slow(); // the glide, the reveal and four passages on software WebGL
  await toConstellation(page);
  // An open description closes as the ship departs; nothing can be selected while the constellation fades.
  const react = page.getByRole("button", { name: "React", exact: true });
  await react.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "React" })).toBeVisible();
  await page.getByRole("button", { name: "Set Sail" }).click();
  await expect(page.getByRole("region", { name: "React" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "React", exact: true })).toHaveCount(0);
  await expect(state(page)).toHaveAttribute("data-exp-state", "voyage", PASSAGE);

  // Phase 5: she lies at the first milestone with its panel open; Next (or →) sails on to the next one.
  await expect(page.getByRole("region", { name: /Started B\.Tech/ })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(state(page)).toHaveAttribute("data-exp-state", "travelling");
  await expect(page.getByRole("region", { name: "Hack-Attack" })).toBeVisible(PASSAGE);
  await expect(page.getByText(/^2 \/ \d+$/)).toBeVisible();
  await page.keyboard.press("Escape"); // the details close; Previous / Next stay
  await expect(page.getByRole("region", { name: "Hack-Attack" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Previous:/ })).toBeVisible();

  // To the projects, then change course mid-passage to the contact horizon: it ends where it was last sent.
  await navigate(page, "Projects");
  await expect(state(page)).toHaveAttribute("data-exp-state", "travelling");
  await navigate(page, "Contact");
  await expect(state(page)).toHaveAttribute("data-exp-state", "contact", PASSAGE);

  // Home: the constellation and Set Sail are back.
  await navigate(page, "Skills");
  await expect(state(page)).toHaveAttribute("data-exp-state", "techExplore", PASSAGE);
  await expect(page.getByRole("button", { name: "Set Sail" })).toBeVisible();
  await expect(page.getByRole("button", { name: "React", exact: true })).toBeVisible();
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("Set Sail and travel are short veiled cuts that land in the right state", async ({ page }) => {
    test.slow();
    await toConstellation(page);
    await page.getByRole("button", { name: "Set Sail" }).click();
    await expect(state(page)).toHaveAttribute("data-exp-state", "voyage", PASSAGE);
    await navigate(page, "Projects");
    await expect(state(page)).toHaveAttribute("data-exp-state", "port", PASSAGE);
  });
});
