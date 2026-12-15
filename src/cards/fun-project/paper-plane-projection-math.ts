import type { Vec2 } from "@/lib/origami-plane";

export interface PaperPlanePoint {
  x: number;
  y: number;
}

const cross = (a: Vec2, b: Vec2, c: Vec2) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

export const getTriangleAffine = (
  source: readonly [Vec2, Vec2, Vec2],
  points: readonly [PaperPlanePoint, PaperPlanePoint, PaperPlanePoint]
) => {
  const [s0, s1, s2] = source;
  const [p0, p1, p2] = points;
  const determinant = cross(s0, s1, s2);
  if (Math.abs(determinant) < 1e-5) {
    return null;
  }
  const a =
    ((p1.x - p0.x) * (s2[1] - s0[1]) - (p2.x - p0.x) * (s1[1] - s0[1])) /
    determinant;
  const c =
    ((s1[0] - s0[0]) * (p2.x - p0.x) - (s2[0] - s0[0]) * (p1.x - p0.x)) /
    determinant;
  const b =
    ((p1.y - p0.y) * (s2[1] - s0[1]) - (p2.y - p0.y) * (s1[1] - s0[1])) /
    determinant;
  const d =
    ((s1[0] - s0[0]) * (p2.y - p0.y) - (s2[0] - s0[0]) * (p1.y - p0.y)) /
    determinant;
  const e = p0.x - a * s0[0] - c * s0[1];
  const f = p0.y - b * s0[0] - d * s0[1];
  return `matrix(${a} ${b} ${c} ${d} ${e} ${f})`;
};
