// One shared wave definition for the ocean shader (uniforms) and CPU buoyancy, so the ship rides the rendered surface.
// A JONSWAP spectrum sampled into Gerstner waves, sorted longest first: the first `displaced` waves move vertices (and
// buoyancy); every wave contributes to the per-pixel normals. Metres and seconds; the ship is ~40 m long.

export type Wave = {
  dirX: number;
  dirZ: number;
  k: number;
  amp: number;
  omega: number;
  q: number;
  phase: number;
};

const G = 9.81;
/** Wind/swell heading (degrees in the xz plane, atan2(z, x)); the sea runs at an angle across the stern. */
export const WIND_DEG = 20;
const FETCH_GAMMA = 3.3; // JONSWAP peak enhancement
const PEAK_WAVELENGTH = 35; // a young (not fully developed) sea for this wind
const PEAK_OMEGA = Math.sqrt((G * 2 * Math.PI) / PEAK_WAVELENGTH);
const MIN_WAVELENGTH = 0.5;
const MAX_WAVELENGTH = 80;
/** Total Gerstner pinch of the displaced set, Σ q·k·A: crests sharpen but never loop. */
const DISPLACED_STEEPNESS = 0.55;
/** Scales the spectrum to the target sea state. */
const AMPLITUDE_SCALE = 0.85; // significant wave height ≈ 0.95 m

export const WAVE_COUNT = 48;
export const DISPLACED_COUNT = 16;

// Deterministic so the sea (and the clipping test) is the same on every load.
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** JONSWAP spectral density S(ω), m²·s. */
function jonswap(omega: number) {
  const alpha = 0.0081;
  const sigma = omega <= PEAK_OMEGA ? 0.07 : 0.09;
  const r = Math.exp(-((omega - PEAK_OMEGA) ** 2) / (2 * sigma ** 2 * PEAK_OMEGA ** 2));
  return ((alpha * G * G) / omega ** 5) * Math.exp(-1.25 * (PEAK_OMEGA / omega) ** 4) * FETCH_GAMMA ** r;
}

function buildWaves(): Wave[] {
  const rand = mulberry32(1847);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const omegaMin = Math.sqrt((G * 2 * Math.PI) / MAX_WAVELENGTH);
  const omegaMax = Math.sqrt((G * 2 * Math.PI) / MIN_WAVELENGTH);
  const waves: Wave[] = [];
  for (let i = 0; i < WAVE_COUNT; i++) {
    // Log-spaced frequencies with jitter, so no two waves share a wavelength (no regular interference pattern).
    const f = (i + 0.2 + 0.6 * rand()) / WAVE_COUNT;
    const omega = omegaMin * (omegaMax / omegaMin) ** f;
    const dOmega = (omega * Math.log(omegaMax / omegaMin)) / WAVE_COUNT;
    const k = (omega * omega) / G;
    // Short chop (< 6 m) boosted: the bare JONSWAP tail under-represents wind-driven slopes (Cox–Munk rms ≈ 0.19).
    const chop =
      1 + 0.9 * Math.min(1, Math.max(0, Math.log(6 / ((2 * Math.PI * G) / (omega * omega))) / Math.log(12)));
    const amp = AMPLITUDE_SCALE * chop * Math.sqrt(2 * jonswap(omega) * dOmega);
    // Directional spread widens with frequency: long swell follows the wind, short chop scatters.
    const spread = ((18 + 40 * f) * Math.PI) / 180;
    const angle = (WIND_DEG * Math.PI) / 180 + gauss() * spread;
    waves.push({
      dirX: Math.cos(angle),
      dirZ: Math.sin(angle),
      k,
      amp,
      omega,
      q: 0,
      phase: rand() * 2 * Math.PI,
    });
  }
  waves.sort((a, b) => a.k - b.k); // longest first
  // Only displaced waves pinch; an equal share each keeps the sum < 1 (no looping crests).
  for (let i = 0; i < DISPLACED_COUNT; i++)
    waves[i].q = DISPLACED_STEEPNESS / DISPLACED_COUNT / (waves[i].k * waves[i].amp);
  return waves;
}

export const WAVES: readonly Wave[] = buildWaves();

/**
 * Gentle long-period swell on top of either sea (FFT or Gerstner): one linear wave from a distant storm, at an angle to
 * the local wind sea. Shared by both shaders (uniforms) and all buoyancy paths, so the ship's slow bob matches it.
 */
export const SWELL = (() => {
  const wavelength = 72;
  const angle = ((WIND_DEG - 35) * Math.PI) / 180;
  const k = (2 * Math.PI) / wavelength;
  return { dirX: Math.cos(angle), dirZ: Math.sin(angle), k, amp: 0.2, omega: Math.sqrt(G * k) }; // period ≈ 6.8 s
})();

export function swellHeight(x: number, z: number, t: number) {
  return SWELL.amp * Math.sin(SWELL.k * (SWELL.dirX * x + SWELL.dirZ * z) - SWELL.omega * t);
}
export const MAX_WAVES = WAVE_COUNT;

/** Displaced surface point for the undisplaced grid point (x0, z0), using the first `count` waves. Mirrors the shader. */
export function displace(x0: number, z0: number, t: number, count: number, out = { x: 0, y: 0, z: 0 }) {
  out.x = x0;
  out.y = 0;
  out.z = z0;
  for (let i = 0; i < count; i++) {
    const w = WAVES[i];
    const th = w.k * (w.dirX * x0 + w.dirZ * z0) - w.omega * t + w.phase;
    const c = Math.cos(th);
    out.x += w.q * w.amp * w.dirX * c;
    out.z += w.q * w.amp * w.dirZ * c;
    out.y += w.amp * Math.sin(th);
  }
  out.y += swellHeight(x0, z0, t);
  return out;
}

const tmp = { x: 0, y: 0, z: 0 };

/** Water height at world (x, z). Gerstner moves points sideways, so find the grid point that lands on (x, z) first. */
export function heightAt(x: number, z: number, t: number, count: number) {
  let x0 = x;
  let z0 = z;
  for (let i = 0; i < 4; i++) {
    displace(x0, z0, t, count, tmp);
    x0 += x - tmp.x;
    z0 += z - tmp.z;
  }
  return displace(x0, z0, t, count, tmp).y;
}
