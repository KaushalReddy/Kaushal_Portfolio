import { expect, test } from "vitest";
import { bakeDetail } from "./detail";
import { FFT_CASCADES, FFT_SIZE } from "./spectrum";

test.each([1, 2])(
  "baked detail cascade %i carries the spectrum's slope variance (Parseval) and packs losslessly enough",
  (c) => {
    const N = FFT_SIZE;
    const { size, h0 } = FFT_CASCADES[c];
    const dk = (2 * Math.PI) / size;
    const idx = (n: number) => (n < N / 2 ? n : n - N);
    let expected = 0;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        const hr = h0[i * 4] + h0[i * 4 + 2];
        const hi = h0[i * 4 + 1] + h0[i * 4 + 3];
        expected += ((idx(x) * dk) ** 2 + (idx(y) * dk) ** 2) * (hr * hr + hi * hi);
      }
    const layer = bakeDetail(c);
    expect(layer.variance / expected).toBeCloseTo(1, 6);
    // Decoded variance from the packed bytes (what the shader reconstructs) is within 5%.
    const b = layer.texture.image.data as Uint8Array;
    let decoded = 0;
    for (let i = 0; i < N * N; i++)
      decoded += (((b[i * 4] / 255) * 2 - 1) ** 2 + ((b[i * 4 + 1] / 255) * 2 - 1) ** 2) * layer.scale ** 2;
    expect(decoded / (N * N) / layer.variance).toBeGreaterThan(0.95);
    expect(decoded / (N * N) / layer.variance).toBeLessThan(1.05);
  },
);
