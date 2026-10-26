// Safari 26 on iPhone/iPad (Liquid Glass) only shows real page pixels behind its status bar and floating toolbar
// when there is content there: above the scroll position at the top (a "runway") and below the visible area at the
// bottom. A fixed layer never shows through; Safari paints a solid tint instead. So on iOS the canvas is taller than
// the screen by these amounts, the page holds itself scrolled to the runway (scene/Experience), and the camera renders
// the extra rows as a seamless continuation of the same view (CameraRig: setViewOffset). Everything that frames the
// scene or places DOM over it uses the visible size. 0 elsewhere, where nothing changes.
// shortcut: the 128 px values are empirical (community reports, 2026); tune them on a real device if bands remain.

const BLEED_PX = 128;

const isIos = () =>
  typeof navigator !== "undefined" &&
  (/iPhone|iPad/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/** Canvas pixels beyond the visible viewport, above and below. */
export const bleed = isIos() ? { top: BLEED_PX, bottom: BLEED_PX } : { top: 0, bottom: 0 };

/** The visible part of a canvas of `size` (the screen the composition is designed for). */
export const visible = (size: { width: number; height: number }) => ({
  width: size.width,
  height: size.height - bleed.top - bleed.bottom,
});

/**
 * Inline position for full-screen overlays (intro, constellation, welcome title, veil): page content over exactly the
 * visible screen, never position: fixed (Safari 26 special-cases fixed layers at the edges). scene/Experience sets
 * the variables on iOS (the runway offset and the screen height); elsewhere it is the page top and the screen height.
 * Inline rather than a CSS class, so no stylesheet build step or stale browser cache can drop it.
 */
export const screenBox = {
  position: "absolute",
  left: 0,
  right: 0,
  top: "var(--screen-top, 0px)",
  height: "var(--screen-h, 100dvh)",
} as const;
