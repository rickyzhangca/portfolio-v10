import { assert, describe, expect, it } from "vitest";
import { createMossFrostScissors } from "./moss-frost";

const scene = { height: 1125, width: 2001 };
const half = { height: 563, width: 1001 };
const quarter = { height: 282, width: 501 };
const scissors = createMossFrostScissors(scene, half, quarter);

// Bilinear samples address the texel centres on either side of the UV.
const expectTaps = (
  start: number,
  end: number,
  size: number,
  minUv: number,
  maxUv: number,
  offset: number
) => {
  expect(start).toBeLessThanOrEqual(Math.floor(minUv * size - offset - 0.5));
  expect(end).toBeGreaterThan(Math.ceil(maxUv * size + offset - 0.5));
};

describe("Moss frost scissors", () => {
  it("covers both lenses and all source taps on odd targets at fractional DPR", () => {
    const dock = { height: 88, width: 655, x: 300.5, y: 532.25 };
    const close = { height: 56, width: 56, x: 973.5, y: 550 };
    const clip = scissors(1.5, [{ ...dock, refractStrength: 14 }, close]);
    assert.isNotNull(clip);
    const { down1, down2, horizontal, vertical } = clip;
    const w = quarter.width;
    const h = quarter.height;
    expectTaps(
      vertical.x0,
      vertical.x1,
      w,
      ((dock.x - 1.2 - 14 * 1.049) * 1.5) / scene.width,
      ((close.x + close.width + 1.2 + 18 * 1.049) * 1.5) / scene.width,
      0
    );
    expectTaps(
      horizontal.y0,
      horizontal.y1,
      h,
      (vertical.y0 + 0.5) / h,
      (vertical.y1 - 0.5) / h,
      7.395_38
    );
    expectTaps(
      down2.x0,
      down2.x1,
      w,
      (horizontal.x0 + 0.5) / w,
      (horizontal.x1 - 0.5) / w,
      7.395_38
    );
    expectTaps(
      down1.x0,
      down1.x1,
      half.width,
      (down2.x0 + 0.5) / w,
      (down2.x1 - 0.5) / w,
      0.5
    );
    expectTaps(
      down1.y0,
      down1.y1,
      half.height,
      (down2.y0 + 0.5) / h,
      (down2.y1 - 0.5) / h,
      0.5
    );
    expect(down1.y0).toBeGreaterThan(half.height / 2);
  });

  it("clips a moving lens at the viewport and ignores a departed neighbour", () => {
    const dock = { height: 50, width: 500, x: 750, y: 560 };
    const gone = { height: 44, width: 44, x: 10, y: 565 };
    const clip = scissors(2, [dock, gone]);
    assert.isNotNull(clip);
    for (const [pass, bounds] of Object.entries(clip)) {
      const target = pass === "down1" ? half : quarter;
      expect(bounds.x0).toBeGreaterThan(target.width / 2);
      expect(bounds.x1).toBe(target.width);
      expect(bounds.y1).toBe(target.height);
    }
    expect(scissors(2, [null, gone])).toBeNull();
    expect(scissors(2, [{ ...dock, height: 1 }, null])).toBeNull();
  });
});
