import { describe, expect, it } from "vitest";
import { packCurlMap, toHalf } from "./paper-curl-map";

const fromHalf = (bits: number) => {
  const sign = bits >= 0x80_00 ? -1 : 1;
  const rest = bits % 0x80_00;
  const exponent = Math.floor(rest / 1024);
  const mantissa = rest % 1024;
  return exponent === 0
    ? sign * mantissa * 2 ** -24
    : sign * (1 + mantissa / 1024) * 2 ** (exponent - 15);
};

describe("toHalf", () => {
  it("encodes exact half floats", () => {
    expect(toHalf(0)).toBe(0);
    expect(toHalf(1)).toBe(0x3c_00);
    expect(toHalf(-2)).toBe(0xc0_00);
    expect(toHalf(0.5)).toBe(0x38_00);
    expect(toHalf(65_504)).toBe(0x7b_ff);
    expect(toHalf(1e9)).toBe(0x7b_ff);
  });

  it("round-trips within half precision", () => {
    for (const value of [0.001, 0.3, 1.7, -12.25, 300]) {
      expect(fromHalf(toHalf(value))).toBeCloseTo(value, 2);
    }
    expect(fromHalf(toHalf(3e-6))).toBeCloseTo(3e-6, 7);
  });
});

describe("packCurlMap", () => {
  // Two 4 x 2 tiles: a height ramp along x in the first, flat in the second.
  const width = 8;
  const height = 2;
  const source = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = x < 4 ? Math.round((x / 3) * 65_535) : 0;
      const i = (y * width + x) * 4;
      source[i] = Math.floor(value / 256);
      source[i + 1] = value % 256;
      source[i + 2] = 128;
      source[i + 3] = 255;
    }
  }
  const packed = packCurlMap(source, width, height);
  const at = (x: number, y: number, channel: number) =>
    fromHalf(packed[(y * width + x) * 4 + channel] ?? 0);

  it("unpacks the 16-bit height and the AO", () => {
    expect(at(3, 0, 0)).toBeCloseTo(1, 3);
    expect(at(1, 1, 0)).toBeCloseTo(1 / 3, 3);
    expect(at(5, 0, 3)).toBeCloseTo(128 / 255, 2);
  });

  it("takes slopes per tile width inside each tile", () => {
    // 1/3 per texel over a 4-texel tile: 4/3 per tile width.
    expect(at(1, 0, 1)).toBeCloseTo(4 / 3, 2);
    // The second tile's edge does not see the first tile's ramp.
    expect(at(4, 0, 1)).toBeCloseTo(0, 3);
    expect(at(2, 0, 2)).toBeCloseTo(0, 3);
  });
});
