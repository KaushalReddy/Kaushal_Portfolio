// Provisional profiles (docs/PLAN.md, performance table) until measured on the reference devices.
export type Quality = "high" | "adaptive";

export const PROFILES = {
  high: { dpr: [1, 2] as [number, number], waves: 6, oceanSegments: 384, shadows: true },
  adaptive: { dpr: [1, 1.5] as [number, number], waves: 4, oceanSegments: 256, shadows: false },
} satisfies Record<Quality, unknown>;

/** Starting guess; PerformanceMonitor downgrades to "adaptive" if the frame rate drops. */
export function detectQuality(): Quality {
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const lowEnd = matchMedia("(pointer: coarse)").matches || navigator.hardwareConcurrency <= 4 || memory <= 4;
  return lowEnd ? "adaptive" : "high";
}
