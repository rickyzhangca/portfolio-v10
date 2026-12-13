import {
  evaluateOrigamiMesh,
  getOrigamiModel,
  type PaperPlaneVariant,
  PLANE_CY,
  PLANE_WIDTH,
} from "./origami-plane";
import { buildPlaneMatrix } from "./plane-flight-pose-step";
import type { LocalPlanePose } from "./plane-flight-types";

export type OutlinePoint = readonly [number, number];

export interface PlaneOutlineCamera {
  /** Eye offset south of the plane's centre, in local px. */
  readonly eyeOffsetY: number;
  /** Eye height above the desk, in local px. */
  readonly eyeZ: number;
}

const cross = (o: OutlinePoint, a: OutlinePoint, b: OutlinePoint) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

const halfHull = (points: OutlinePoint[]): OutlinePoint[] => {
  const hull: OutlinePoint[] = [];
  for (const point of points) {
    while (
      hull.length >= 2 &&
      cross(hull.at(-2) as OutlinePoint, hull.at(-1) as OutlinePoint, point) <=
        0
    ) {
      hull.pop();
    }
    hull.push(point);
  }
  return hull.slice(0, -1);
};

/** Convex hull (Andrew's monotone chain), counter-clockwise in y-down px. */
export const convexHull = (input: readonly OutlinePoint[]): OutlinePoint[] => {
  const points = [...input].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return [...halfHull(points), ...halfHull(points.reverse())];
};

/** Pushes every point `pad` px away from the points' centroid. */
export const padOutline = (
  points: readonly OutlinePoint[],
  pad: number
): OutlinePoint[] => {
  let cx = 0;
  let cy = 0;
  for (const [x, y] of points) {
    cx += x / points.length;
    cy += y / points.length;
  }
  return points.map(([x, y]) => {
    const length = Math.hypot(x - cx, y - cy) || 1;
    return [x + ((x - cx) / length) * pad, y + ((y - cy) / length) * pad];
  });
};

/**
 * Screen outline (convex hull, local card px) of the folded origami model in
 * `pose`, projected exactly as the lit plane draws it: rotated about the
 * card's centre, lifted and glided, seen from the perspective eye.
 */
export const getLitPlaneOutline = (
  variant: PaperPlaneVariant,
  pose: LocalPlanePose,
  camera: PlaneOutlineCamera
): OutlinePoint[] => {
  const mesh = evaluateOrigamiMesh(getOrigamiModel(variant), 1);
  const m = buildPlaneMatrix(0, pose.pitch, pose.roll);
  const cx = PLANE_WIDTH / 2;
  const eyeY = PLANE_CY + camera.eyeOffsetY;
  const points = mesh.vertices.map(({ position }): OutlinePoint => {
    const [px, py, z] = position;
    const x = px - cx;
    const y = py - PLANE_CY;
    const wx = cx + pose.glide + m[0] * x + m[1] * y + m[2] * z;
    const wy = PLANE_CY + m[3] * x + m[4] * y + m[5] * z;
    const wz = pose.lift + m[6] * x + m[7] * y + m[8] * z;
    const w = Math.max(camera.eyeZ - wz, 80) / camera.eyeZ;
    return [cx + (wx - cx) / w, eyeY + (wy - eyeY) / w];
  });
  return convexHull(points);
};
