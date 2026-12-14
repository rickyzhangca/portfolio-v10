import { describe, expect, it } from "vitest";
import { buildLaminateMips, downsampleLaminate } from "./desk-laminate-map";

type Texel = [number, number, number];
const even = (count: number): Texel[] =>
  Array.from({ length: count }, () => [128, 128, 158]);

const level = (pixels: Texel[]) => {
  const size = Math.sqrt(pixels.length);
  const data = new Uint8ClampedArray(pixels.length * 4);
  pixels.forEach(([r, g, b], i) => {
    data.set([r, g, b, 255], i * 4);
  });
  return { data, size };
};

describe("desk laminate mips", () => {
  it("keeps a flat, even tile as it is", () => {
    const next = downsampleLaminate(level(even(4)));
    expect(next.size).toBe(1);
    expect([...next.data]).toEqual([128, 128, 158, 255]);
  });

  it("turns slopes that cancel out into roughness", () => {
    const next = downsampleLaminate(
      level([
        [255, 128, 158],
        [1, 128, 158],
        [255, 128, 158],
        [1, 128, 158],
      ])
    );
    expect(next.data[0]).toBe(128);
    expect(next.data[2]).toBeGreaterThan(158);
  });

  it("builds every level down to one texel", () => {
    const mips = buildLaminateMips(level(even(16)));
    expect(mips.map((mip) => mip.size)).toEqual([4, 2, 1]);
  });
});
