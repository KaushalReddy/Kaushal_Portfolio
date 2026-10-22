import { expect, test } from "vitest";
import { FFT_CASCADES, fftDisplacement, significantWaveHeight, stockhamPass } from "./spectrum";

test("the Stockham passes compute the inverse DFT in natural order (the GPU butterfly's index math)", () => {
  const N = 16;
  const input = new Float64Array(N * 2).map(() => Math.random() * 2 - 1);
  let data = input;
  for (let size = 2; size <= N; size *= 2) data = stockhamPass(data, size, N);
  for (let x = 0; x < N; x++) {
    let re = 0;
    let im = 0;
    for (let k = 0; k < N; k++) {
      const a = (2 * Math.PI * k * x) / N;
      re += input[k * 2] * Math.cos(a) - input[k * 2 + 1] * Math.sin(a);
      im += input[k * 2] * Math.sin(a) + input[k * 2 + 1] * Math.cos(a);
    }
    expect(data[x * 2]).toBeCloseTo(re, 9);
    expect(data[x * 2 + 1]).toBeCloseTo(im, 9);
  }
});

test("the FFT sea is the calm-to-moderate target state", () => {
  expect(significantWaveHeight()).toBeCloseTo(0.9, 2);
  let max = 0;
  for (let t = 0; t < 60; t += 0.5) max = Math.max(max, Math.abs(fftDisplacement(3, -7, t).y));
  expect(max).toBeLessThan(1.2);
  expect(FFT_CASCADES.every((c) => c.significant.length > 0)).toBe(true);
});
