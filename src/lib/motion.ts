const query = typeof window === "undefined" ? null : matchMedia("(prefers-reduced-motion: reduce)");

/** Live OS setting (read per event/frame; the media query object is cached). */
export const reducedMotion = () => query?.matches ?? false;
