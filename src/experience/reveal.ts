import { MathUtils } from "three";

// Scroll input for the sail reveal (docs/PLAN.md "Scroll interaction: GSAP Observer"): normalised, clamped deltas
// accumulate a target progress the director eases the reveal towards. Pure (times passed in), so it is unit-tested;
// ui/RevealInput binds it to GSAP Observer.

export const REVEAL_INPUT = {
  /** Wheel pixels for the whole reveal (a short, deliberate scroll: about a dozen mouse-wheel notches). */
  wheelLength: 1400,
  /** Largest single wheel step counted (px), so one flick of a free-spinning wheel cannot run the whole reveal. */
  maxWheelStep: 100,
  /** A swipe of this many screen heights runs the whole reveal. */
  touchLength: 1.1,
  /**
   * A swipe starts the reveal only once it has gone this many screen heights upward (≈ 50 px on a phone): a finger
   * resting on the screen, or wobbling while it looks around or turns the wheel, never starts it.
   */
  touchStart: 0.06,
  /** Input ignored for this long after enabling: a trackpad's leftover momentum from the glide is not a request. */
  guardMs: 400,
  /** Past this, a pause in input lets the reveal finish by itself. */
  commitAt: 0.85,
  commitIdleMs: 1000,
};

export type RevealInput = ReturnType<typeof createRevealInput>;

export function createRevealInput(o = REVEAL_INPUT) {
  let target = 0;
  let enabledAt = Infinity;
  let lastInput = -Infinity;
  let committed = false;
  /** Upward swipe px gathered before the reveal has started (touch only). */
  let pending = 0;
  return {
    get target() {
      return target;
    },
    get committed() {
      return committed;
    },
    /** Starts listening from `now` (after the intro has faded in); input in the first guardMs is ignored. */
    enable(now: number) {
      enabledAt = now;
      target = 0;
      lastInput = -Infinity;
      committed = false;
      pending = 0;
    },
    disable() {
      enabledAt = Infinity;
    },
    /**
     * One input event: `forward` px towards the reveal (wheel down, swipe up; negative goes back). Returns the new
     * target progress, or null when the event is ignored (disabled, inside the guard, or already committed).
     */
    input(forward: number, kind: "wheel" | "touch", viewportHeight: number, now: number) {
      if (committed || now < enabledAt + o.guardMs) return null;
      if (kind === "touch" && target === 0) {
        // Not started yet: gather the upward swipe (downward undoes it) until it is deliberate.
        pending = Math.max(0, pending + forward);
        if (pending < o.touchStart * viewportHeight) return null;
        forward = pending;
        pending = 0;
      }
      const step =
        kind === "wheel"
          ? MathUtils.clamp(forward, -o.maxWheelStep, o.maxWheelStep) / o.wheelLength
          : forward / (o.touchLength * viewportHeight);
      target = MathUtils.clamp(target + step, 0, 1);
      lastInput = now;
      if (target >= 1) committed = true;
      return target;
    },
    /** True once (then committed) when the visitor has scrolled past commitAt and paused for commitIdleMs. */
    shouldCommit(now: number) {
      if (committed || target < o.commitAt || now - lastInput < o.commitIdleMs) return false;
      committed = true;
      return true;
    },
    /** The Unfurl cue or a key: no more scrubbing. */
    commit() {
      committed = true;
    },
  };
}
