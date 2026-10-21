// Quality ladder (provisional, see docs/PLAN.md performance table) and the governor that walks it.
// Steps degrade one cost at a time, keeping the same sea for as long as possible: resolution first, then shadows, then
// FFT detail, and only as the last resort the Gerstner ocean (which matches the FFT look, see ocean/detail.ts).

export type OceanModel = "fft" | "gerstner";

export type Profile = {
  dpr: [number, number];
  shadows: boolean;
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

export const STEPS: readonly Profile[] = [
  { ...base, dpr: [1, 2], shadows: true, ocean: "fft" },
  { ...base, dpr: [1, 1.5], shadows: true, ocean: "fft" },
  { ...base, dpr: [1, 1.5], shadows: false, ocean: "fft" },
  { ...base, dpr: [1, 1.5], shadows: false, ocean: "fft", fftSize: 64 },
  { ...base, dpr: [1, 1.25], shadows: false, ocean: "fft", fftSize: 64, fftCascades: 2 },
  {
    ...base,
    dpr: [1, 1.25],
    shadows: false,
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

/** Starting step: low-end devices start on the adaptive step, everything else on high. */
export function detectStep(): number {
  const pinned = pinnedStep();
  if (pinned !== null) return pinned;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const lowEnd = matchMedia("(pointer: coarse)").matches || navigator.hardwareConcurrency <= 4 || memory <= 4;
  return lowEnd ? ADAPTIVE : HIGH;
}

export const GOVERNOR = {
  /** Seconds after arrival (and after any step change) during which samples are ignored: shader/texture warm-up. */
  settleSeconds: 5,
  /** fps below this for `declineSamples` consecutive 1 s samples steps down one level. */
  declineFps: 45,
  declineSamples: 4,
  /** fps above this for `inclineSamples` consecutive samples steps back up one level. */
  inclineFps: 56,
  inclineSamples: 8,
  /** After an upgrade that has to be undone, wait this long (doubling each time) before trying again. */
  retrySeconds: 20,
};

/**
 * Hysteresis frame-rate governor. Feed it one fps sample per second via `sample()`; it returns the step to use.
 * Pure (no timers, no DOM) so it is unit-tested; `holdModelSwitch` lets the caller defer a change of ocean model
 * until the camera is moving (the Begin Voyage glide).
 */
export class QualityGovernor {
  step: number;
  private quietUntil: number;
  private low = 0;
  private high = 0;
  private retryAfter = 0;
  private backoff = GOVERNOR.retrySeconds;
  private lastUpgradeAt = -Infinity;

  constructor(start: number, now: number) {
    this.step = start;
    this.quietUntil = now + GOVERNOR.settleSeconds;
  }

  /** Call when the scene (re)starts or anything heavy loads: ignore samples for the settle time. */
  settle(now: number) {
    this.quietUntil = now + GOVERNOR.settleSeconds;
    this.low = this.high = 0;
  }

  sample(fps: number, now: number, holdModelSwitch = false): number {
    if (now < this.quietUntil) return this.step;
    this.low = fps < GOVERNOR.declineFps ? this.low + 1 : 0;
    this.high = fps > GOVERNOR.inclineFps ? this.high + 1 : 0;

    if (this.low >= GOVERNOR.declineSamples && this.step < ADAPTIVE) {
      const next = this.step + 1;
      if (holdModelSwitch && STEPS[next].ocean !== STEPS[this.step].ocean) return this.step;
      // A drop soon after an upgrade means that upgrade did not hold: back off before trying it again.
      if (now - this.lastUpgradeAt < GOVERNOR.settleSeconds + GOVERNOR.declineSamples + 2) {
        this.retryAfter = now + this.backoff;
        this.backoff *= 2;
      }
      return this.change(next, now);
    }
    if (this.high >= GOVERNOR.inclineSamples && this.step > HIGH && now >= this.retryAfter) {
      const next = this.step - 1;
      if (holdModelSwitch && STEPS[next].ocean !== STEPS[this.step].ocean) return this.step;
      this.lastUpgradeAt = now;
      return this.change(next, now);
    }
    return this.step;
  }

  private change(step: number, now: number) {
    this.step = step;
    this.settle(now);
    return step;
  }
}
