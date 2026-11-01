import { expect, test, type Page } from "@playwright/test";

// The sail reveal and the tech constellation (docs/PLAN.md Phase 2 acceptance 4, 6, 7, 9, 16; Phase 3 keyboard).
// Small viewport and ?step=1 as in controls.spec.ts: software WebGL is slow at full size.
test.use({ viewport: { width: 640, height: 400 } });

const state = (page: Page) => page.locator("[data-exp-state]");

async function toHelm(page: Page) {
  await page.goto("/?test=fast&step=1");
  // The island loads in the background after arrival and on software WebGL holds the page for minutes: let it finish
  // first, so it never competes with the steps under test (as in voyage.spec.ts).
  await expect(state(page)).toHaveAttribute("data-island-ready", "true", { timeout: 240_000 });
  await page.getByRole("button", { name: "Begin Voyage" }).click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "intro");
}

test("scrolling at the helm starts the reveal; it ends at the constellation, which the keyboard can explore", async ({
  page,
}) => {
  test.slow(); // the glide, the whole reveal and the constellation checks run near 2 min on software WebGL
  await toHelm(page);
  await page.mouse.move(320, 120);
  // Input is ignored until the intro has settled (plus the momentum guard), so keep scrolling until it counts.
  await expect
    .poll(async () => {
      await page.mouse.wheel(0, 100);
      return state(page).getAttribute("data-exp-state");
    })
    .toBe("sailReveal");
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 100);
  await expect(state(page)).toHaveAttribute("data-exp-state", "techExplore");

  // Every constellation icon is a real button; Enter opens its details, Esc closes them and returns focus.
  const react = page.getByRole("button", { name: "React", exact: true });
  await react.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("region", { name: "React" });
  await expect(panel).toBeVisible();
  // Name and description only: no project associations in the tech interface.
  await expect(panel).toContainText(
    "A component-based library I use to build reusable, interactive user interfaces.",
  );
  await expect(panel.getByRole("link")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(react).toBeFocused();
  // The rest are one click away; selecting one never restarts anything.
  await page.getByRole("button", { name: /all skills/i }).click();
  await page.getByRole("button", { name: "Express", exact: true }).click();
  await expect(page.getByRole("region", { name: "Express" })).toBeVisible();
  await expect(state(page)).toHaveAttribute("data-exp-state", "techExplore");
  // MY STACK opens the toolkit overview (one description at a time); the full list holds every skill, nodes included.
  await page.getByRole("button", { name: "My stack", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "My stack" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Express" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /all skills/i }).click();
  await expect(page.locator("#all-skills").getByRole("button", { name: "React", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  // Set Sail is a live control from Phase 4 (sailing itself: voyage.spec.ts).
  const setSail = page.getByRole("button", { name: "Set Sail" });
  await expect(setSail).toBeEnabled();
  await expect(setSail).not.toHaveAttribute("aria-disabled");
});

test("the Unfurl cue and the ↓ key each play the reveal to the end", async ({ page }) => {
  test.slow(); // two full visits (load, glide, reveal) on software WebGL
  await toHelm(page);
  await page.getByRole("button", { name: /Scroll to unfurl the sail/ }).click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "techExplore");

  await toHelm(page); // a fresh visit
  await page.keyboard.press("ArrowDown");
  await expect(state(page)).toHaveAttribute("data-exp-state", "techExplore");
});

test.describe("touch", () => {
  test.use({ viewport: { width: 390, height: 640 }, hasTouch: true, isMobile: true });

  test("a swipe up at the helm starts the reveal", async ({ page }) => {
    await toHelm(page);
    const cdp = await page.context().newCDPSession(page);
    const swipe = async () => {
      const points = [520, 440, 360, 280, 200];
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: 195, y: points[0] }],
      });
      for (const y of points.slice(1))
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 195, y }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await expect
      .poll(async () => {
        await swipe();
        return state(page).getAttribute("data-exp-state");
      })
      .not.toBe("intro");
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("scrolling does not scrub; the Unfurl cue cuts to the constellation", async ({ page }) => {
    await toHelm(page);
    await page.mouse.move(320, 120);
    await page.waitForTimeout(2500); // past the settle time and guard: a scroll would count if scrubbing were on
    for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 100);
    await expect(state(page)).toHaveAttribute("data-exp-state", "intro");
    await page.getByRole("button", { name: /Scroll to unfurl the sail/ }).click();
    await expect(state(page)).toHaveAttribute("data-exp-state", "techExplore");
  });
});
