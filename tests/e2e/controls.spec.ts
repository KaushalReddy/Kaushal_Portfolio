import { expect, test, type Page } from "@playwright/test";

// ?step=1 pins the high profile's sea with its 2048 shadow map: the 4096 map of step 0 renders too slowly on the
// software GL these tests run on (scene load alone neared the 60 s timeout).

// ?test exposes the controllers as window.__helm (see scene/Interaction.tsx); read-only.
const read = <T = number>(page: Page, expr: string) => page.evaluate(`window.__helm.${expr}`) as Promise<T>;
const state = (page: Page) => page.locator("[data-exp-state]");

// Small viewport: software WebGL renders the helm at seconds per frame at full size, and every input waits a frame.
test.use({ viewport: { width: 480, height: 320 } });

/**
 * Opens the experience and lets the island finish loading first: it loads in the background after arrival, and on
 * software WebGL its textures and shaders hold the page for minutes, so a drag or click landing then is applied late
 * (as in voyage.spec.ts).
 */
async function open(page: Page) {
  await page.goto("/?test=fast&step=1");
  await expect(state(page)).toHaveAttribute("data-island-ready", "true", { timeout: 240_000 });
}

async function toHelm(page: Page) {
  await page.getByRole("button", { name: "Begin Voyage" }).click();
  await expect(state(page)).toHaveAttribute("data-exp-state", "intro");
  // ?test=fast finishes the glide within a frame or two; on software WebGL the camera is drawn at the helm only a
  // few (slow) frames later. Wait until the wheel is on screen at helm size before aiming at it.
  await expect.poll(() => read(page, "wheelOnScreen().radius")).toBeGreaterThan(60);
  // …and holds still there across rendered frames (software WebGL draws a frame every second or so, so two quick
  // reads in a row can come from the same frame).
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const helm = (window as unknown as { __helm: { wheelOnScreen: () => { x: number; y: number } } })
          .__helm;
        const a = helm.wheelOnScreen();
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
        const b = helm.wheelOnScreen();
        return Math.hypot(a.x - b.x, a.y - b.y);
      }),
    )
    .toBeLessThan(3);
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
}

test("arrival: drag orbits all the way round the ship under a grab cursor, and the glide starts from there", async ({
  page,
}) => {
  await open(page);
  await expect(state(page)).toHaveAttribute("data-exp-state", "arrival");
  await expect(page.locator("canvas")).toHaveCSS("cursor", "grab");
  await drag(page, [400, 160], [250, 120]);
  await expect.poll(() => read(page, "orbit().az")).toBeGreaterThan(0.3);
  await drag(page, [470, 160], [0, 160]); // on round the ship: there is no azimuth limit
  await expect.poll(() => read(page, "orbit().az"), { timeout: 10_000 }).toBeGreaterThan(Math.PI);
  await toHelm(page);
});

test("helm: a drag on the wheel spins it (and never orbits); the mouse looks around elsewhere", async ({
  page,
}) => {
  await open(page);
  await toHelm(page);
  const hub = await read<{ x: number; y: number; radius: number }>(page, "wheelOnScreen()");
  const r = hub.radius * 0.7;
  await page.mouse.move(hub.x + r, hub.y);
  await expect(page.locator("canvas")).toHaveCSS("cursor", "grab");
  await page.mouse.down();
  // A quarter turn clockwise on screen: right of the hub → below it.
  for (let i = 1; i <= 4; i++) {
    const a = (-i / 4) * (Math.PI / 2);
    await page.mouse.move(hub.x + r * Math.cos(a), hub.y - r * Math.sin(a));
  }
  expect(await read(page, "wheelAngle()")).toBeGreaterThan(1.2);
  await page.mouse.up();
  await expect(state(page)).toHaveAttribute("data-exp-state", "intro");
  expect(await read(page, "orbit()")).toEqual({ az: 0, el: 0 });
  // Mouse off the wheel, top-left: the gaze turns left and up.
  await page.mouse.move(5, 5, { steps: 2 });
  await expect.poll(() => read(page, "look().yaw")).toBeLessThan(-0.1);
  await expect.poll(() => read(page, "look().pitch")).toBeGreaterThan(0.05);
});

test("the wheel's DOM mirror turns it with the arrow keys", async ({ page }) => {
  await open(page);
  await toHelm(page);
  const mirror = page.getByRole("button", { name: "Turn the wheel" });
  await mirror.focus();
  await expect(mirror).toBeVisible(); // shown once focused
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => read(page, "wheelAngle()")).toBeGreaterThan(0.2);
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
  await expect.poll(() => read(page, "wheelAngle()")).toBeLessThan(-0.2);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("orbit stops on release, there is no look-around and the wheel has no momentum", async ({ page }) => {
    await open(page);
    await expect(state(page)).toHaveAttribute("data-exp-state", "arrival");
    await drag(page, [400, 160], [300, 160]);
    const released = await read(page, "orbit().az");
    await page.waitForTimeout(500);
    expect(await read(page, "orbit().az")).toBe(released);

    await toHelm(page);
    await page.mouse.move(5, 5, { steps: 2 });
    await page.waitForTimeout(500);
    expect(await read(page, "look()")).toEqual({ yaw: 0, pitch: 0 });

    await page.getByRole("button", { name: "Turn the wheel" }).focus();
    await page.keyboard.press("ArrowRight");
    const turned = await read(page, "wheelAngle()");
    expect(turned).toBeGreaterThan(0.3); // a direct step, not an impulse
    await page.waitForTimeout(300);
    const later = await read(page, "wheelAngle()");
    expect(later).toBeLessThanOrEqual(turned); // never coasts further
    expect(later).toBeGreaterThan(0);
  });
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("a drag that starts on the wheel spins it; any other drag looks around", async ({ page }) => {
    test.slow(); // every CDP touch event waits for a frame, seconds each on software GL: it neared the 120 s timeout
    // Touch devices default to the adaptive sea, whose roll swings the wheel across the slow software-GL frames
    // between reading its position and touching it; step 1's calmer FFT sea keeps the target still.
    await open(page);
    await toHelm(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = async (points: [number, number][]) => {
      const at = ([x, y]: [number, number]) => [{ x, y }];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(points[0]) });
      for (const p of points.slice(1))
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(p) });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const hub = await read<{ x: number; y: number; radius: number }>(page, "wheelOnScreen()");
    const r = hub.radius * 0.7;
    await touch(
      [0, 1, 2, 3, 4].map((i) => [
        hub.x + r * Math.cos((-i * Math.PI) / 8),
        hub.y - r * Math.sin((-i * Math.PI) / 8),
      ]),
    );
    expect(await read(page, "wheelAngle()")).toBeGreaterThan(1);
    expect(await read(page, "look()")).toEqual({ yaw: 0, pitch: 0 });

    await touch([
      [40, 300],
      [140, 300],
      [240, 300],
    ]); // off the wheel, dragging right: the view turns left
    await expect.poll(() => read(page, "look().yaw")).toBeLessThan(-0.05);
  });
});
