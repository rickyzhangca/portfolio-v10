import type { PaperPlaneVariant } from "@/lib/origami-plane";
import {
  getPaperPlaneProjection,
  type PaperPlanePoint,
} from "./paper-plane-projection";

const cross = (
  origin: PaperPlanePoint,
  first: PaperPlanePoint,
  second: PaperPlanePoint
) =>
  (first.x - origin.x) * (second.y - origin.y) -
  (first.y - origin.y) * (second.x - origin.x);

const halfHull = (points: PaperPlanePoint[]) => {
  const hull: PaperPlanePoint[] = [];
  for (const point of points) {
    while (
      hull.length >= 2 &&
      cross(hull.at(-2) ?? point, hull.at(-1) ?? point, point) <= 0
    ) {
      hull.pop();
    }
    hull.push(point);
  }
  return hull.slice(0, -1);
};

const silhouetteCache = new Map<PaperPlaneVariant, string>();

export const getPlaneSilhouette = (variant: PaperPlaneVariant): string => {
  const cached = silhouetteCache.get(variant);
  if (cached) {
    return cached;
  }
  const points = getPaperPlaneProjection(variant).flatMap((panel) =>
    panel.faces.flatMap((face) => face.points)
  );
  const sorted = points.sort((a, b) => a.x - b.x || a.y - b.y);
  const hull = [...halfHull(sorted), ...halfHull([...sorted].reverse())];
  const silhouette = hull
    .map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");
  silhouetteCache.set(variant, silhouette);
  return silhouette;
};
