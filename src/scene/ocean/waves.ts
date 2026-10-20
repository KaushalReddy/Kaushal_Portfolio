// Gerstner wave set shared by the ocean shader (uniforms) and CPU buoyancy, so the ship rides exactly the rendered surface.
// Units are metres and seconds; the ship model is ~40 m long.

export type Wave = { dirX: number; dirZ: number; k: number; amp: number; omega: number; q: number };

const G = 9.81;

function wave(angleDeg: number, wavelength: number, amp: number, steepness: number): Wave {
  const a = (angleDeg * Math.PI) / 180;
  const k = (2 * Math.PI) / wavelength;
  // q·k·A = steepness/6 per wave, so the sum over all waves stays < 1 and crests never loop.
  return {
    dirX: Math.cos(a),
    dirZ: Math.sin(a),
    k,
    amp,
    omega: Math.sqrt(G * k),
    q: steepness / (k * amp * 6),
  };
}

/** Longest swell first: the adaptive profile renders only the first N. */
export const WAVES: readonly Wave[] = [
  wave(20, 64, 0.55, 0.5),
  wave(-15, 37, 0.32, 0.5),
  wave(55, 23, 0.18, 0.45),
  wave(-40, 14, 0.1, 0.4),
  wave(5, 8.5, 0.06, 0.35),
  wave(75, 5.3, 0.035, 0.3),
];

export const MAX_WAVES = WAVES.length;

/** Displaced surface point for the undisplaced grid point (x0, z0). Mirrors `gerstner()` in the ocean shader. */
export function displace(x0: number, z0: number, t: number, count: number, out = { x: 0, y: 0, z: 0 }) {
  out.x = x0;
  out.y = 0;
  out.z = z0;
  for (let i = 0; i < count; i++) {
    const w = WAVES[i];
    const th = w.k * (w.dirX * x0 + w.dirZ * z0) - w.omega * t;
    const c = Math.cos(th);
    out.x += w.q * w.amp * w.dirX * c;
    out.z += w.q * w.amp * w.dirZ * c;
    out.y += w.amp * Math.sin(th);
  }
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
