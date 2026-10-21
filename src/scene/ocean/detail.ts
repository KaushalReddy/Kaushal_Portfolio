import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RepeatWrapping,
  UnsignedByteType,
} from "three";
import { FFT_CASCADES, FFT_SIZE, stockhamPass } from "./spectrum";

// The Gerstner fallback's short waves: the FFT sea's own detail cascades, inverse-transformed once on the CPU (t = 0)
// into tiling slope textures. Same spectrum, same chop, no float render targets needed. The shader scrolls two copies
// of each at different angles and scales, so the frozen snapshot neither tiles visibly nor looks static.

const N = FFT_SIZE;

/** 2D inverse FFT (rows then columns) with the same Stockham passes the GPU uses. */
function ifft2(data: Float64Array) {
  const row = new Float64Array(N * 2);
  for (const vertical of [false, true])
    for (let line = 0; line < N; line++) {
      for (let i = 0; i < N; i++) {
        const j = vertical ? i * N + line : line * N + i;
        row[i * 2] = data[j * 2];
        row[i * 2 + 1] = data[j * 2 + 1];
      }
      let out: Float64Array = row;
      for (let size = 2; size <= N; size *= 2) out = stockhamPass(out, size, N);
      for (let i = 0; i < N; i++) {
        const j = vertical ? i * N + line : line * N + i;
        data[j * 2] = out[i * 2];
        data[j * 2 + 1] = out[i * 2 + 1];
      }
    }
}

export type DetailLayer = { texture: DataTexture; scale: number; size: number; variance: number };

/** Slope field (∂h/∂x, ∂h/∂z) of cascade `c` at t = 0, packed RGBA8: rg = slope/scale, ba = (slope/scale)². */
export function bakeDetail(c: number): DetailLayer {
  const { size, h0 } = FFT_CASCADES[c];
  const dk = (2 * Math.PI) / size;
  const idx = (n: number) => (n < N / 2 ? n : n - N);
  // Two real fields in one complex transform: C = (i kx h) + i·(i kz h) → real part ∂h/∂x, imaginary part ∂h/∂z.
  const data = new Float64Array(N * N * 2);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const hr = h0[i * 4] + h0[i * 4 + 2];
      const hi = h0[i * 4 + 1] + h0[i * 4 + 3];
      const kx = idx(x) * dk;
      const kz = idx(y) * dk;
      data[i * 2] = -kx * hi - kz * hr;
      data[i * 2 + 1] = kx * hr - kz * hi;
    }
  ifft2(data);
  let max = 1e-6;
  let variance = 0;
  for (let i = 0; i < N * N * 2; i++) {
    max = Math.max(max, Math.abs(data[i]));
    variance += data[i] ** 2 / (N * N);
  }
  const scale = max * 1.01;
  const bytes = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const sx = data[i * 2] / scale;
    const sz = data[i * 2 + 1] / scale;
    bytes[i * 4] = Math.round((sx * 0.5 + 0.5) * 255);
    bytes[i * 4 + 1] = Math.round((sz * 0.5 + 0.5) * 255);
    bytes[i * 4 + 2] = Math.round(sx * sx * 255);
    bytes[i * 4 + 3] = Math.round(sz * sz * 255);
  }
  const texture = new DataTexture(bytes, N, N, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return { texture, scale, size, variance };
}

/** Exported for the test: the raw slope field before packing. */
export const _ifft2 = ifft2;
