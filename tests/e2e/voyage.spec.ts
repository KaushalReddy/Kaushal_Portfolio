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

/**
 * Every state the machine passes through, recorded in the page as it happens: brief states (docking lasts well under
 * a second at 50×) are asserted from this record instead of being caught by polling.
 */
async function recordStates(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { seenStates: string[] }).seenStates = seen;
    new MutationObserver(() => {
      const now = document.querySelector("[data-exp-state]")?.getAttribute("data-exp-state");
      if (now && now !== seen.at(-1)) seen.push(now);
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-exp-state"],
    });
  });
}
const seenStates = (page: Page) =>
  page.evaluate(() => (window as unknown as { seenStates: string[] }).seenStates);

async function toConstellation(page: Page) {
  await recordStates(page);
  await page.goto("/?test=fast&step=1");
  // The island loads in the background after arrival; on software WebGL its build and shader compile hold the page
  // for minutes. Let it finish first, so it never competes with the steps under test.
  await expect(state(page)).toHaveAttribute("data-island-ready", "true", PASSAGE);
  await page.getByRole("button", { name: "Begin Voyage" }).click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "intro");
  await page.getByRole("button", { name: /unfurl the sail/ }).click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "techExplore", PASSAGE);
}

async function navigate(page: Page, station: string) {
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: station, exact: true }).click();
}

test("Set Sail starts the voyage and the journey film; its last screen brings her to the island's harbour", async ({
  page,
}) => {
  test.slow(); // the glide, the reveal, the film and the arrival on software WebGL
  await toConstellation(page);
  // An open description closes as the ship departs; nothing can be selected while the constellation fades.
  const react = page.getByRole("button", { name: "React", exact: true });
  await react.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "React" })).toBeVisible();
  // The film runs on its own clock (50× under ?test=fast), so a slow frame can carry it past the first shot before
  // any check from here lands. Pause it from inside the page the moment its first title is in the DOM (a mutation
  // observer runs before the next frame can advance it), with the real Pause control.
  await page.evaluate(() => {
    const pauseOnFirst = () => {
      const title = document.getElementById("journey-title");
      const pause = document.querySelector<HTMLButtonElement>('button[aria-label="Pause"]');
      if (!title?.textContent?.includes("Started B.Tech") || !pause) return false;
      pause.click();
      return true;
    };
    const watch = new MutationObserver(() => pauseOnFirst() && watch.disconnect());
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.getByRole("button", { name: "Set Sail" }).click();
  await expect(page.getByRole("region", { name: "React" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "React", exact: true })).toHaveCount(0);
  await expect(state(page)).toHaveAttribute("data-exp-state", "voyage", PASSAGE);

  // Phase 5: the journey film opens on the first achievement; → (or Next) cuts to the next; Pause holds it.
  await expect(page.getByRole("region", { name: /Started B\.Tech/ })).toBeVisible();
  const pause = page.getByRole("button", { name: "Pause" });
  await expect(pause).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("region", { name: "Hackathons" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Events" }).getByRole("listitem")).toHaveCount(5);
  await expect(state(page)).toHaveAttribute("data-exp-state", "voyage");
  await expect(page.getByRole("button", { name: /^Previous:/ })).toBeEnabled();

  // The last screen's Projects →: her one arrival at the island's harbour, then the island overview.
  await page.getByRole("button", { name: /^Next:/ }).click();
  await page.getByRole("button", { name: /^Next:/ }).click();
  await page.getByRole("button", { name: "On to the projects" }).click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "island", PASSAGE);
  expect((await seenStates(page)).slice(-3)).toEqual(["voyage", "docking", "island"]); // by way of her one arrival
  await page.waitForTimeout(3000); // and stays there: nothing sails her on
  await expect(state(page)).toHaveAttribute("data-exp-state", "island");
});

// Split from the test above at the island (each is several minutes on software WebGL): here the menu's Projects
// brings her there straight from the constellation.
test("the island: a district and a landmark and back; the menu changes course mid-passage, and Skills brings the constellation back", async ({
  page,
}) => {
  test.slow(); // the glide, the reveal, the arrival and three passages on software WebGL
  await toConstellation(page);
  await navigate(page, "Projects");
  await expect(state(page)).toHaveAttribute("data-exp-state", "island", PASSAGE);
  expect((await seenStates(page)).slice(-2)).toEqual(["docking", "island"]); // by way of her one arrival

  // Phase 6: one island, four districts. A district, one of its landmarks with its verified feature, back out.
  const districts = page.getByRole("navigation", { name: "Districts" });
  await expect(
    districts.getByRole("button", { name: /APEX F1|ReConnect|Healio|Grant Agent System/ }),
  ).toHaveCount(4); // the labels (the phone list is hidden here)
  await districts
    .getByRole("button", { name: /ReConnect/ })
    .first()
    .click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "district");
  await page
    .getByRole("navigation", { name: "ReConnect landmarks" })
    .getByRole("button", { name: "Main hall" })
    .click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "checkpoint");
  const details = page.getByRole("region", { name: /Role-based dashboards|Main hall/ });
  await expect(details).toContainText("Role-based dashboards");
  await expect(details.getByRole("link", { name: /Repository/ })).toHaveAttribute(
    "href",
    "https://github.com/KaushalReddy/ReConnect",
  );
  await page.getByRole("button", { name: "Back" }).click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "district");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "island");

  // On to the contact horizon, then change course mid-passage back to the journey: it ends where it was last sent.
  // At 50× the passage can end before a second click from here lands, so the course change is made from inside the
  // page the moment the passage starts (the menu's real Journey item), and the state it was made in is recorded.
  await page.evaluate(() => {
    const el = document.querySelector("[data-exp-state]")!;
    const watch = new MutationObserver(() => {
      if (el.getAttribute("data-exp-state") !== "travelling") return;
      watch.disconnect();
      document.documentElement.dataset.courseChangedIn = el.getAttribute("data-exp-state")!;
      [...document.querySelectorAll<HTMLButtonElement>("#nav-menu button")]
        .find((b) => b.textContent?.trim() === "Journey")!
        .click();
    });
    watch.observe(el, { attributes: true, attributeFilter: ["data-exp-state"] });
  });
  await navigate(page, "Contact");
  await expect(page.locator("html")).toHaveAttribute("data-course-changed-in", "travelling");
  await expect(state(page)).toHaveAttribute("data-exp-state", "voyage", PASSAGE);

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
    const setSail = page.getByRole("button", { name: "Set Sail" });
    await expect(setSail).toBeVisible();
    await expect(setSail).toBeEnabled();
    await setSail.click();
    await expect(state(page)).toHaveAttribute("data-exp-state", "voyage", PASSAGE);
    // Reduced motion: the film starts paused (still shots, WCAG 2.2.2).
    await expect(page.getByRole("button", { name: "Pause" })).toHaveAttribute("aria-pressed", "true");
    await navigate(page, "Projects");
    await expect(state(page)).toHaveAttribute("data-exp-state", "island", PASSAGE);
  });
});
