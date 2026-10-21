// Provisional profiles (docs/PLAN.md, performance table) until measured on the reference devices.
export type Quality = "high" | "adaptive";
// fft: GPU FFT ocean (falls back to Gerstner without float render targets). Gerstner path: waves displace vertices and
// buoyancy, normalWaves shade the per-pixel normal (ocean/waves.ts, longest first).

export const PROFILES = {
  high: {
    dpr: [1, 2] as [number, number],
    waves: 16,
    normalWaves: 32,
    oceanSegments: 384,
    shadows: true,
    fft: true,
  },
  adaptive: {
    dpr: [1, 1.5] as [number, number],
    waves: 10,
    normalWaves: 16,
    oceanSegments: 256,
    shadows: false,
    fft: false,
  },
} satisfies Record<Quality, unknown>;

/** `?quality=high|adaptive` pins the profile (tests, screenshots, profiling); the frame-rate monitor then stays off. */
export function pinnedQuality(): Quality | null {
  const q = new URLSearchParams(location.search).get("quality");
  return q === "high" || q === "adaptive" ? q : null;
}

/** Starting guess; PerformanceMonitor downgrades to "adaptive" if the frame rate drops. */
export function detectQuality(): Quality {
  const pinned = pinnedQuality();
  if (pinned) return pinned;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const lowEnd = matchMedia("(pointer: coarse)").matches || navigator.hardwareConcurrency <= 4 || memory <= 4;
  return lowEnd ? "adaptive" : "high";
}
