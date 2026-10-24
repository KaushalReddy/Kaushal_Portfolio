import { useEffect, useRef } from "react";

/**
 * Calls `draw` every animation frame while `active` (and the component is mounted): for DOM overlays that copy
 * GSAP- or render-loop-owned values to styles without React state per frame.
 */
export function useAnimationFrame(draw: (now: DOMHighResTimeStamp) => void, active = true) {
  const latest = useRef(draw);
  useEffect(() => {
    latest.current = draw;
  });
  useEffect(() => {
    if (!active) return;
    let frame = requestAnimationFrame(function tick(now) {
      latest.current(now);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);
}
