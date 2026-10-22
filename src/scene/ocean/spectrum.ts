// Tessendorf FFT ocean spectrum, shared by the GPU simulation (fft.ts) and CPU checks (buoyancy clipping test, GPU
// validation). Conventions: field(x) = Σ_k F(k)·e^{+i k·x}; texel n ↔ wave index m = n < N/2 ? n : n − N;
// choppy displacement D = +i·(k/|k|)·h (towards crests), so the Jacobian drops below 1 at crests (foam).

import { WIND_DEG, swellHeight } from "./waves";

export const FFT_SIZE = 128; // 256 measured ~8–15 ms per frame on the reference Mac; 128 keeps all band edges resolvable
/** Tile sizes (m): incommensurate so their repeats never line up; coarse to fine. */
export const CASCADES = [337, 43.7, 6.9] as const;
/** Each wavenumber belongs to exactly one cascade: |k| bands split where the finer tile starts resolving well. */
const BAND_EDGES = [0, (2 * Math.PI * 4) / CASCADES[1], (2 * Math.PI * 4) / CASCADES[2], Infinity];
/** Horizontal (choppy) displacement scale λ. */
export const CHOPPINESS = 0.85;
/** Target significant wave height (m): the calm-to-moderate sea the hull's clipping margins were tuned for. */
const TARGET_HS = 0.9;

const G = 9.81;
const PEAK_WAVELENGTH = 35;
const PEAK_OMEGA = Math.sqrt((G * 2 * Math.PI) / PEAK_WAVELENGTH);
const SPREAD_S = 6; // cos^2s(θ/2) directional spreading: mostly downwind, a little across and upwind
const SMALL_WAVE_CUTOFF = 0.02; // m: damp capillary-scale bins (Phillips-style exp(−k²l²))

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function jonswap(omega: number) {
  const sigma = omega <= PEAK_OMEGA ? 0.07 : 0.09;
  const r = Math.exp(-((omega - PEAK_OMEGA) ** 2) / (2 * sigma ** 2 * PEAK_OMEGA ** 2));
  return ((0.0081 * G * G) / omega ** 5) * Math.exp(-1.25 * (PEAK_OMEGA / omega) ** 4) * 3.3 ** r;
}

// cos^2s normaliser over θ ∈ [−π, π], computed numerically once.
const SPREAD_NORM = (() => {
  let sum = 0;
  for (let i = 0; i < 2000; i++) {
    const th = -Math.PI + ((i + 0.5) / 2000) * 2 * Math.PI;
    sum += Math.cos(th / 2) ** (2 * SPREAD_S) * ((2 * Math.PI) / 2000);
  }
  return 1 / sum;
})();
const WIND = (WIND_DEG * Math.PI) / 180;

/** Directional wavenumber spectrum S(kx, kz) in m⁴ (variance per dk²). */
function spectrumK(kx: number, kz: number) {
  const k = Math.hypot(kx, kz);
  if (k < 1e-6) return 0;
  const omega = Math.sqrt(G * k);
  const dOmegaDk = G / (2 * omega);
  const dTheta = Math.atan2(kz, kx) - WIND;
  const D = SPREAD_NORM * Math.abs(Math.cos(dTheta / 2)) ** (2 * SPREAD_S);
  // Wind-driven short waves: the bare JONSWAP tail gives an rms slope of ~0.12; Cox–Munk measures ~0.19 at this
  // wind. Boost amplitudes smoothly from ×1 at 12 m to ×2.1 at 0.6 m wavelength (variance ×4.4).
  const wavelength = (2 * Math.PI) / k;
  const u = Math.min(1, Math.max(0, Math.log(12 / wavelength) / Math.log(20)));
  const boost = 1 + 1.1 * u * u * (3 - 2 * u);
  return ((jonswap(omega) * dOmegaDk) / k) * D * Math.exp(-((k * SMALL_WAVE_CUTOFF) ** 2)) * boost * boost;
}

export type Cascade = {
  size: number;
  /** Per texel RGBA: h0(k).re, h0(k).im, conj(h0(−k)).re, conj(h0(−k)).im. Row-major, N×N. */
  h0: Float32Array;
  /** Indices of this cascade's bins among those carrying 99.9% of the total height variance (for CPU sampling). */
  significant: Int32Array;
};

const waveIndex = (n: number) => (n < FFT_SIZE / 2 ? n : n - FFT_SIZE);

function buildCascades(): Cascade[] {
  const N = FFT_SIZE;
  const rand = mulberry32(90210);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const raw = CASCADES.map((size, c) => {
    const dk = (2 * Math.PI) / size;
    const amp = new Float32Array(N * N * 2);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const kx = waveIndex(x) * dk;
        const kz = waveIndex(y) * dk;
        const k = Math.hypot(kx, kz);
        const inBand = k >= BAND_EDGES[c] && k < BAND_EDGES[c + 1];
        const a = inBand ? Math.sqrt(spectrumK(kx, kz) * dk * dk * 0.5) : 0;
        const i = (y * N + x) * 2;
        amp[i] = gauss() * a;
        amp[i + 1] = gauss() * a;
      }
    return { size, amp };
  });
  // Normalise the total height variance (Σ over cascades and bins of E|h|²) to the target sea state.
  let variance = 0;
  for (const { amp } of raw)
    for (let i = 0; i < amp.length; i += 2) variance += 2 * (amp[i] ** 2 + amp[i + 1] ** 2);
  const scale = TARGET_HS / (4 * Math.sqrt(variance));
  const all: { c: number; i: number; e: number }[] = [];
  const built = raw.map(({ size, amp }, c) => {
    const h0 = new Float32Array(N * N * 4);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        const j = ((N - y) % N) * N + ((N - x) % N); // −k
        h0[i * 4] = amp[i * 2] * scale;
        h0[i * 4 + 1] = amp[i * 2 + 1] * scale;
        h0[i * 4 + 2] = amp[j * 2] * scale;
        h0[i * 4 + 3] = -amp[j * 2 + 1] * scale;
        const e = h0[i * 4] ** 2 + h0[i * 4 + 1] ** 2 + h0[i * 4 + 2] ** 2 + h0[i * 4 + 3] ** 2;
        if (e > 0) all.push({ c, i, e });
      }
    return { size, h0, significant: [] as number[] };
  });
  // Bins carrying 99.9% of the total height variance, across all cascades (fine-cascade bins are mostly mm-scale).
  all.sort((a, b) => b.e - a.e);
  const total = all.reduce((sum, b) => sum + b.e, 0);
  let acc = 0;
  for (const b of all) {
    if (acc >= total * 0.999) break;
    acc += b.e;
    built[b.c].significant.push(b.i);
  }
  return built.map((c) => ({ ...c, significant: Int32Array.from(c.significant) }));
}

export const FFT_CASCADES: readonly Cascade[] = buildCascades();

/** Significant wave height of the generated sea (m), for checks. */
export function significantWaveHeight() {
  let variance = 0;
  for (const { h0 } of FFT_CASCADES)
    for (let i = 0; i < h0.length; i += 4)
      variance += h0[i] ** 2 + h0[i + 1] ** 2 + h0[i + 2] ** 2 + h0[i + 3] ** 2;
  return 4 * Math.sqrt(variance);
}

/**
 * CPU reference of the GPU surface at undisplaced point (x0, z0): returns displaced position offset (λDx, h, λDz).
 * Sums only the significant bins, so it is cheap enough for tests and GPU validation (not per frame).
 */
export function fftDisplacement(x0: number, z0: number, t: number, out = { x: 0, y: 0, z: 0 }) {
  out.x = out.y = out.z = 0;
  const N = FFT_SIZE;
  for (const { size, h0, significant } of FFT_CASCADES) {
    const dk = (2 * Math.PI) / size;
    for (let s = 0; s < significant.length; s++) {
      const i = significant[s];
      const kx = waveIndex(i % N) * dk;
      const kz = waveIndex(Math.floor(i / N)) * dk;
      const k = Math.hypot(kx, kz);
      const w = Math.sqrt(G * k) * t;
      const c = Math.cos(w);
      const sn = Math.sin(w);
      // h(k,t) = h0 e^{iωt} + conj(h0(−k)) e^{−iωt}
      const hr = h0[i * 4] * c - h0[i * 4 + 1] * sn + h0[i * 4 + 2] * c + h0[i * 4 + 3] * sn;
      const hi = h0[i * 4] * sn + h0[i * 4 + 1] * c - h0[i * 4 + 2] * sn + h0[i * 4 + 3] * c;
      const ph = kx * x0 + kz * z0;
      const pc = Math.cos(ph);
      const ps = Math.sin(ph);
      const re = hr * pc - hi * ps; // Re(h e^{ik·x})
      const im = hr * ps + hi * pc; // Im(h e^{ik·x})
      out.y += re;
      // D = +i k̂ h (points move towards crests, as in the Gerstner path) → Re(D e^{ik·x}) = −k̂ · Im(h e^{ik·x})
      out.x -= (CHOPPINESS * kx * im) / k;
      out.z -= (CHOPPINESS * kz * im) / k;
    }
  }
  return out;
}

const tmp = { x: 0, y: 0, z: 0 };
/** Water height at world (x, z) on the FFT sea plus the swell: invert the choppy displacement first (as the GPU probe pass does). */
export function fftHeightAt(x: number, z: number, t: number) {
  let x0 = x;
  let z0 = z;
  for (let i = 0; i < 3; i++) {
    fftDisplacement(x0, z0, t, tmp);
    x0 = x - tmp.x;
    z0 = z - tmp.z;
  }
  return fftDisplacement(x0, z0, t, tmp).y + swellHeight(x, z, t);
}

/**
 * One 1D Stockham radix-2 inverse FFT pass, exactly as the GPU butterfly shader indexes it (natural order in and out).
 * `size` = 2, 4, …, N. Exported so the index math is unit-tested against a naive DFT.
 */
export function stockhamPass(input: Float64Array, size: number, N: number) {
  const out = new Float64Array(N * 2);
  for (let index = 0; index < N; index++) {
    const evenIndex = Math.floor(index / size) * (size / 2) + (index % (size / 2));
    const oddIndex = evenIndex + N / 2;
    const angle = (2 * Math.PI * index) / size; // + : inverse transform
    const tr = Math.cos(angle);
    const ti = Math.sin(angle);
    const or = input[oddIndex * 2];
    const oi = input[oddIndex * 2 + 1];
    out[index * 2] = input[evenIndex * 2] + tr * or - ti * oi;
    out[index * 2 + 1] = input[evenIndex * 2 + 1] + tr * oi + ti * or;
  }
  return out;
}
