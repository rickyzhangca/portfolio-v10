import {
  DART_SHEET_LENGTH,
  DART_SHEET_WIDTH,
  PLANE_HEIGHT,
  PLANE_WIDTH,
} from "./origami-plane-types";
import { REST_YAW_RAD } from "./plane-flight-math";
import { convexHull, type OutlinePoint, padOutline } from "./plane-outline";

const HOVER_CLEARANCE_PAD_PX = 18;
const HOVER_NOSE_GLIDE_PX = 14;
const SHEET_CLEARANCE_PAD_PX = 24;

export const PLANE_ROTATED_AABB_WIDTH =
  PLANE_WIDTH * Math.abs(Math.cos(REST_YAW_RAD)) +
  PLANE_HEIGHT * Math.abs(Math.sin(REST_YAW_RAD));

const COS = Math.cos(REST_YAW_RAD);
const SIN = Math.sin(REST_YAW_RAD);
const INV_COS = Math.cos(-REST_YAW_RAD);
const INV_SIN = Math.sin(-REST_YAW_RAD);

/** Local-space bounding rectangle of the unfolded US Letter sheet + clearance. */
export const PLANE_SHEET_HULL: readonly OutlinePoint[] = (() => {
  const halfW = DART_SHEET_LENGTH * 0.5 + SHEET_CLEARANCE_PAD_PX;
  const halfH = DART_SHEET_WIDTH * 0.5 + SHEET_CLEARANCE_PAD_PX;
  const cx = PLANE_WIDTH * 0.5;
  const cy = PLANE_HEIGHT * 0.5;
  return [
    [cx - halfW, cy - halfH],
    [cx + halfW, cy - halfH],
    [cx + halfW, cy + halfH],
    [cx - halfW, cy + halfH],
  ];
})();

export const buildPlaneHulls = (silhouette: string) => {
  const points: OutlinePoint[] = silhouette.split(" ").map((pair) => {
    const [x, y] = pair.split(",").map(Number);
    return [x ?? 0, y ?? 0] as const;
  });
  const rest = convexHull(points);
  const shifted = rest.map(([x, y]) => [x + HOVER_NOSE_GLIDE_PX, y] as const);
  const hover = padOutline(
    convexHull([...rest, ...shifted]),
    HOVER_CLEARANCE_PAD_PX
  );
  return { hover, rest };
};

export const screenToPlaneLocal = (
  sx: number,
  sy: number,
  cx: number,
  cy: number,
  scale: number
): OutlinePoint => {
  const dx = (sx - cx) / scale;
  const dy = (sy - cy) / scale;
  return [
    PLANE_WIDTH * 0.5 + dx * INV_COS - dy * INV_SIN,
    PLANE_HEIGHT * 0.5 + dx * INV_SIN + dy * INV_COS,
  ];
};

export const planeLocalToWorldDelta = (
  localDx: number,
  localDy: number
): { x: number; y: number } => ({
  x: localDx * COS - localDy * SIN,
  y: localDx * SIN + localDy * COS,
});

const projectPolygon = (
  poly: readonly OutlinePoint[],
  nx: number,
  ny: number
) => {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const [x, y] of poly) {
    const dot = x * nx + y * ny;
    min = Math.min(min, dot);
    max = Math.max(max, dot);
  }
  return [min, max] as const;
};

/** Exact SAT Minimum Translation Vector pushing `itemPoly` out of `planePoly`. */
export const computeSeparationVector = (
  planePoly: readonly OutlinePoint[],
  itemPoly: readonly OutlinePoint[]
): readonly [number, number] | null => {
  let minOverlap = Number.POSITIVE_INFINITY;
  let bestNx = 0;
  let bestNy = 0;

  const testEdges = (poly: readonly OutlinePoint[]) => {
    for (let i = 0; i < poly.length; i += 1) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len < 1e-6) {
        continue;
      }
      const nx = -(y2 - y1) / len;
      const ny = (x2 - x1) / len;
      const [minP, maxP] = projectPolygon(planePoly, nx, ny);
      const [minI, maxI] = projectPolygon(itemPoly, nx, ny);
      const pushPos = maxP - minI;
      const pushNeg = maxI - minP;
      if (pushPos <= 0 || pushNeg <= 0) {
        return false;
      }
      if (pushPos < minOverlap) {
        minOverlap = pushPos;
        bestNx = nx;
        bestNy = ny;
      }
      if (pushNeg < minOverlap) {
        minOverlap = pushNeg;
        bestNx = -nx;
        bestNy = -ny;
      }
    }
    return true;
  };

  if (!(testEdges(planePoly) && testEdges(itemPoly))) {
    return null;
  }
  return [bestNx * minOverlap, bestNy * minOverlap];
};
