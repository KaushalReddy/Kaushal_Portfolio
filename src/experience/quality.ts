// Quality ladder (provisional, see docs/PLAN.md performance table) and the governor that walks it.
// Steps degrade one cost at a time, keeping the same sea for as long as possible: resolution first, then shadow
// resolution, then FFT detail, and only as the last resort the Gerstner ocean (which matches the FFT look, see
// ocean/detail.ts). Shadows are on for the top two steps and off below (owner, 2026-10-23); the change is a 1.5 s fade
// of the shadow intensity (environment/shadows.ts), never a castShadow/renderer toggle, so nothing recompiles.

export type OceanModel = "fft" | "gerstner";

export type Profile = {
  dpr: [number, number];
  /** Sun shadows shown (1) or faded out with their map no longer drawn (0). */
  shadows: 0 | 1;
  /** Shadow map resolution (whole-ship frustum); steps without shadows keep the last size, so nothing reallocates. */
  shadowMap: 4096 | 2048;
  ocean: OceanModel;
  /** FFT grid per cascade (subset of the 128² spectrum: same waves minus the shortest per tile). */
  fftSize: 128 | 64;
  /** FFT cascades in use (the finest tile is dropped first). */
  fftCascades: 3 | 2;
  /** Gerstner waves that displace vertices and drive buoyancy (also the fallback before FFT heights arrive). */
  waves: number;
  oceanSegments: number;
  /** Sharp 8192 sky backdrop (chosen once at startup, never swapped). */
  sharpSky: boolean;
};

const base = { waves: 16, oceanSegments: 384, fftSize: 128, fftCascades: 3, sharpSky: true } as const;

const noShadows = { shadows: 0, shadowMap: 2048 } as const;

export const STEPS: readonly Profile[] = [
  { ...base, dpr: [1, 2], shadows: 1, shadowMap: 4096, ocean: "fft" },
  { ...base, dpr: [1, 1.5], shadows: 1, shadowMap: 2048, ocean: "fft" },
  { ...base, ...noShadows, dpr: [1, 1.5], ocean: "fft" },
  { ...base, ...noShadows, dpr: [1, 1.5], ocean: "fft", fftSize: 64 },
  { ...base, ...noShadows, dpr: [1, 1.25], ocean: "fft", fftSize: 64, fftCascades: 2 },
  {
    ...base,
    ...noShadows,
    dpr: [1, 1.25],
    ocean: "gerstner",
    waves: 10,
    oceanSegments: 256,
    sharpSky: false,
  },
];
export const HIGH = 0;
export const ADAPTIVE = STEPS.length - 1;
export const STEP_NAMES = ["high", "dpr 1.5", "no shadows", "fft 64²", "fft 2 tiles", "gerstner (adaptive)"];

/** `?quality=high|adaptive` or `?step=0…5` pins a step (tests, screenshots, profiling); the governor then stays off. */
export function pinnedStep(): number | null {
  const params = new URLSearchParams(location.search);
  const q = params.get("quality");
  if (q === "high") return HIGH;
  if (q === "adaptive") return ADAPTIVE;
  const s = Number(params.get("step"));
  return params.has("step") && Number.isInteger(s) && s >= 0 && s < STEPS.length ? s : null;
}

const REMEMBERED = "quality-step";

/** Saves the step the governor chose, so the next visit starts there (storage may be unavailable: then it doesn't). */
export function rememberStep(step: number) {
  try {
    localStorage.setItem(REMEMBERED, String(step));
  } catch {}
}

/** The step the governor settled on last visit, or null (none saved, unreadable or out of range). */
export function rememberedStep(): number | null {
  let step = NaN;
  try {
    step = Number(localStorage.getItem(REMEMBERED) ?? NaN);
  } catch {}
  return Number.isInteger(step) && step >= 0 && step < STEPS.length ? step : null;
}

/**
 * Starting step: the step the governor settled on last visit, if any (also the best it will try again, so a step
 * this device could not hold is not retried every visit); otherwise low-end devices start on the adaptive step and
 * everything else on high.
 */
export function detectStep(): number {
  const pinned = pinnedStep();
  if (pinned !== null) return pinned;
  const remembered = rememberedStep();
  if (remembered !== null) return remembered;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const lowEnd = matchMedia("(pointer: coarse)").matches || navigator.hardwareConcurrency <= 4 || memory <= 4;
  return lowEnd ? ADAPTIVE : HIGH;
}

export const GOVERNOR = {
  /** Seconds after arrival (and after any step change) during which samples are ignored: shader/texture warm-up. */
  settleSeconds: 5,
  /** fps below this for `declineSamples` consecutive 1 s samples steps down one level (below ~50 a 60 Hz screen judders). */
  declineFps: 50,
  declineSamples: 4,
  /** fps above this for `inclineSamples` consecutive samples steps back up one level. */
  inclineFps: 56,
  inclineSamples: 8,
  /** After an upgrade that has to be undone (however long it held), wait this long (doubling each time) to retry. */
  retrySeconds: 60,
  /** A step that fails this many times after being upgraded into is never upgraded into again this session. */
  maxFailures: 1,
  /** No step changes while a cinematic plays, nor this long after it ends (its frames are not a fair sample). */
  cinematicDeferSeconds: 3,
};

/**
 * Hysteresis frame-rate governor. Feed it one fps sample per second via `sample()`; it returns the step to use.
 * Pure (no timers, no DOM) so it is unit-tested. `holdModelSwitch` lets the caller defer a downgrade to the
 * Gerstner ocean. `cinematic` is true while a cinematic plays (the Begin Voyage glide, travel, later reveals): nothing
 * changes then or for `cinematicDeferSeconds` after, so the picture never shifts mid-shot.
 */
export class QualityGovernor {
  step: number;
  private quietUntil: number;
  private low = 0;
  private high = 0;
  private retryAfter = 0;
  private backoff = GOVERNOR.retrySeconds;
  /** The current step was reached by an upgrade (so a decline from it is a failed upgrade). */
  private upgradedInto = false;
  private failures = new Map<number, number>();
  /** Lowest step index (best quality) still allowed; raised when a step keeps failing. */
  private ceiling = HIGH;

  /** `ceiling`: the best step it may upgrade into (a step this device already failed on a previous visit). */
  constructor(start: number, now: number, ceiling = HIGH) {
    this.step = start;
    this.ceiling = ceiling;
    this.quietUntil = now + GOVERNOR.settleSeconds;
  }

  /** Call when the scene (re)starts or anything heavy loads: ignore samples for the settle time. */
  settle(now: number) {
    this.quietUntil = now + GOVERNOR.settleSeconds;
    this.low = this.high = 0;
  }

  sample(fps: number, now: number, holdModelSwitch = false, cinematic = false): number {
    if (cinematic) {
      this.quietUntil = Math.max(this.quietUntil, now + GOVERNOR.cinematicDeferSeconds);
      this.low = this.high = 0;
      return this.step;
    }
    if (now < this.quietUntil) return this.step;
    this.low = fps < GOVERNOR.declineFps ? this.low + 1 : 0;
    this.high = fps > GOVERNOR.inclineFps ? this.high + 1 : 0;

    if (this.low >= GOVERNOR.declineSamples && this.step < ADAPTIVE) {
      const next = this.step + 1;
      if (holdModelSwitch && STEPS[next].ocean !== STEPS[this.step].ocean) return this.step;
      if (this.upgradedInto) {
        // The upgrade into this step did not hold: back off (doubling), and stop retrying a step that keeps failing.
        const failed = (this.failures.get(this.step) ?? 0) + 1;
        this.failures.set(this.step, failed);
        if (failed >= GOVERNOR.maxFailures) this.ceiling = Math.max(this.ceiling, next);
        this.retryAfter = now + this.backoff;
        this.backoff *= 2;
      }
      return this.change(next, now, false);
    }
    if (this.high >= GOVERNOR.inclineSamples && this.step > this.ceiling && now >= this.retryAfter) {
      const next = this.step - 1;
      // The ocean-model swap is cross-faded with precompiled shaders, so recovering to the FFT sea needs no hold.
      return this.change(next, now, true);
    }
    return this.step;
  }

  private change(step: number, now: number, upgrade: boolean) {
    this.step = step;
    this.upgradedInto = upgrade;
    this.settle(now);
    return step;
  }
}
