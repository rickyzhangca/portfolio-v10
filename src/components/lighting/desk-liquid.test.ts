import { expect, it } from "vitest";
import { liquidArrival } from "./desk-liquid";
import { pourProgress } from "./desk-material-wave";

it("starts on visible desk and coasts outward without a second acceleration", () => {
  const steps = Array.from({ length: 101 }, (_, i) => pourProgress(i / 100));
  expect(steps[0]).toBeGreaterThan(0);
  expect(steps[100]).toBeGreaterThan(1);
  for (let i = 1; i < steps.length; i += 1) {
    expect(steps[i]).toBeGreaterThan(steps[i - 1]);
    if (i > 1) {
      expect(steps[i] - steps[i - 1]).toBeLessThan(steps[i - 1] - steps[i - 2]);
    }
  }
});

it("flows around both ends of a rotated barrier before filling its centre", () => {
  const { width, pixels } = liquidArrival(960, 640, [
    {
      cx: 700,
      cy: 320,
      halfW: 200,
      halfH: 100,
      cosA: 0,
      sinA: 1,
      radius: 20,
    },
  ]);
  const at = (x: number, y: number) => {
    const offset = (width * y + x) * 4;
    return pixels[offset] * 256 + pixels[offset + 1];
  };
  expect(at(95, 63)).toBe(0);
  expect(at(96, 64)).toBe(0);
  expect(at(162, 21)).toBeLessThan(at(162, 64));
  expect(at(162, 107)).toBeLessThan(at(162, 64));
  expect(at(162, 64)).toBeLessThan(at(140, 64));
});

it("emerges on both sides of a covered centre and uses the full visible travel time", () => {
  const { pixels, width } = liquidArrival(800, 600, [
    { cx: 400, cy: 300, halfW: 300, halfH: 230, cosA: 1, sinA: 0, radius: 20 },
  ]);
  let first = 65_535;
  let last = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3]) {
      const t = pixels[i] * 256 + pixels[i + 1];
      first = Math.min(first, t);
      last = Math.max(last, t);
    }
  }
  expect(first).toBe(0);
  expect(last).toBe(65_535);
  for (const y of [13, 106]) {
    expect(pixels[(y * width + 80) * 4]).toBeLessThan(5);
  }
});
