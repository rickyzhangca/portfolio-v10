import { describe, expect, it } from "vitest";
import { getPlaneHitClipPath, PLANE_HIT_OVERHANG_PX } from "./paper-plane-hit";

const parse = (clipPath: string) =>
  [...clipPath.matchAll(/(-?[\d.]+)px (-?[\d.]+)px/gu)].map(
    ([, x, y]) =>
      [
        Number(x) - PLANE_HIT_OVERHANG_PX,
        Number(y) - PLANE_HIT_OVERHANG_PX,
      ] as const
  );

const inside = (
  polygon: (readonly [number, number])[],
  x: number,
  y: number
) => {
  let hit = false;
  for (const [i, [xi, yi]] of polygon.entries()) {
    const [xj, yj] = polygon.at(i - 1) as readonly [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      hit = !hit;
    }
  }
  return hit;
};

describe("getPlaneHitClipPath", () => {
  it("follows each variant's paper and leaves the box corners empty", () => {
    for (const variant of ["arrowhead", "basic-dart"] as const) {
      const polygon = parse(getPlaneHitClipPath(variant, false));
      expect(inside(polygon, 208, 116)).toBe(true);
      expect(inside(polygon, 400, 20)).toBe(false);
      expect(inside(polygon, 400, 212)).toBe(false);
    }
    // The arrowhead is far shorter than the dart.
    const arrowhead = parse(getPlaneHitClipPath("arrowhead", false));
    expect(inside(arrowhead, 360, 116)).toBe(false);
    expect(
      inside(parse(getPlaneHitClipPath("basic-dart", false)), 360, 116)
    ).toBe(true);
  });

  it("grows over the levitated paper while hovered", () => {
    const rest = parse(getPlaneHitClipPath("basic-dart", false));
    const hovered = parse(getPlaneHitClipPath("basic-dart", true));
    // Just above the resting nose, where the lifted nose sits.
    expect(inside(rest, 405, 95)).toBe(false);
    expect(inside(hovered, 405, 95)).toBe(true);
  });

  it("follows the lit model, rolled onto one wing at rest", () => {
    const rest = parse(getPlaneHitClipPath("basic-dart", false, true));
    // The rolled dart's tail lies left of the plane's box.
    expect(inside(rest, -10, 100)).toBe(true);
    expect(inside(rest, 208, 116)).toBe(true);
    // Its lower wing is foreshortened by the roll.
    expect(inside(rest, 30, 190)).toBe(false);
    expect(inside(rest, 400, 20)).toBe(false);
    for (const [x, y] of parse(getPlaneHitClipPath("basic-dart", true, true))) {
      expect(x).toBeGreaterThanOrEqual(-PLANE_HIT_OVERHANG_PX);
      expect(y).toBeGreaterThanOrEqual(-PLANE_HIT_OVERHANG_PX);
      expect(x).toBeLessThanOrEqual(416 + PLANE_HIT_OVERHANG_PX);
      expect(y).toBeLessThanOrEqual(232 + PLANE_HIT_OVERHANG_PX);
    }
  });
});
