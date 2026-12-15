import {
  PLANE_EYE_OFFSET_Y,
  PLANE_PERSPECTIVE,
} from "@/components/lighting/lit-plane-support";
import {
  DART_HALF_WIDTH,
  getOrigamiModel,
  type PaperPlaneVariant,
  PLANE_CY,
  PLANE_WIDTH,
  type Vec2,
  type Vec3,
} from "@/lib/origami-plane";
import { evalPanelPointRaw } from "@/lib/origami-plane-eval";
import { buildPlaneMatrix, REST_LOCAL_POSE } from "@/lib/plane-flight";
import {
  getTriangleAffine,
  type PaperPlanePoint,
} from "./paper-plane-projection-math";

export type { PaperPlanePoint } from "./paper-plane-projection-math";

export interface PaperPlaneFace {
  depth: number;
  id: string;
  points: readonly PaperPlanePoint[];
  shade: number;
  transform: string;
}

export interface PaperPlanePanel {
  depth: number;
  faces: readonly PaperPlaneFace[];
  id: string;
  outline: readonly PaperPlanePoint[];
}

const transform = (matrix: readonly number[], [x, y, z]: Vec3): Vec3 => [
  (matrix[0] ?? 0) * x + (matrix[1] ?? 0) * y + (matrix[2] ?? 0) * z,
  (matrix[3] ?? 0) * x + (matrix[4] ?? 0) * y + (matrix[5] ?? 0) * z,
  (matrix[6] ?? 0) * x + (matrix[7] ?? 0) * y + (matrix[8] ?? 0) * z,
];

const project = ([x, y, z]: Vec3): PaperPlanePoint => {
  const scale = PLANE_PERSPECTIVE / Math.max(80, PLANE_PERSPECTIVE - z);
  return {
    x: PLANE_WIDTH * 0.5 + x * scale,
    y: PLANE_CY + PLANE_EYE_OFFSET_Y + (y - PLANE_EYE_OFFSET_Y) * scale,
  };
};

const projectionCache = new Map<
  PaperPlaneVariant,
  readonly PaperPlanePanel[]
>();

export const getPaperPlaneProjection = (
  variant: PaperPlaneVariant
): readonly PaperPlanePanel[] => {
  const cached = projectionCache.get(variant);
  if (cached) {
    return cached;
  }

  const model = getOrigamiModel(variant);
  const matrix = buildPlaneMatrix(
    0,
    REST_LOCAL_POSE.pitch,
    REST_LOCAL_POSE.roll
  );
  const panels: PaperPlanePanel[] = [];

  for (const [panelIndex, panel] of model.panels.entries()) {
    const [firstSheetPoint] = panel.polygon;
    if (!firstSheetPoint) {
      continue;
    }
    const firstEvaluation = evalPanelPointRaw(
      panel,
      firstSheetPoint[0],
      firstSheetPoint[1],
      model.sheetLength,
      1
    );
    const worldNormal = transform(matrix, firstEvaluation.normal);
    const firstWorld = transform(matrix, [
      firstEvaluation.pos[0] + model.foldedOffset[0] - PLANE_WIDTH * 0.5,
      firstEvaluation.pos[1] + model.foldedOffset[1] - PLANE_CY,
      firstEvaluation.pos[2] + model.foldedOffset[2],
    ]);
    const view: Vec3 = [
      -firstWorld[0],
      PLANE_EYE_OFFSET_Y - firstWorld[1],
      PLANE_PERSPECTIVE - firstWorld[2],
    ];
    const front =
      worldNormal[0] * view[0] +
        worldNormal[1] * view[1] +
        worldNormal[2] * view[2] >=
      0;
    const faceNormal = worldNormal.map((value) => (front ? value : -value));
    const diffuse = Math.max(
      0,
      (faceNormal[0] ?? 0) * -0.35 +
        (faceNormal[1] ?? 0) * -0.4 +
        (faceNormal[2] ?? 0) * 0.85
    );
    const vertices = panel.polygon.map(([s, t]) => {
      const { pos } = evalPanelPointRaw(panel, s, t, model.sheetLength, 1);
      const position: Vec3 = [
        pos[0] + model.foldedOffset[0] - PLANE_WIDTH * 0.5,
        pos[1] + model.foldedOffset[1] - PLANE_CY,
        pos[2] + model.foldedOffset[2],
      ];
      const world = transform(matrix, position);
      return {
        depth: world[2],
        point: project(world),
        source: [s + DART_HALF_WIDTH, t] as Vec2,
      };
    });
    const [first, ...remaining] = vertices;
    if (!first) {
      continue;
    }

    const faces: PaperPlaneFace[] = [];
    for (let i = 0; i < remaining.length - 1; i += 1) {
      const triangle = [first, remaining[i], remaining[i + 1]] as const;
      if (!(triangle[1] && triangle[2])) {
        continue;
      }
      const source = triangle.map((vertex) => vertex.source) as [
        Vec2,
        Vec2,
        Vec2,
      ];
      const points = triangle.map((vertex) => vertex.point) as [
        PaperPlanePoint,
        PaperPlanePoint,
        PaperPlanePoint,
      ];
      const faceTransform = getTriangleAffine(source, points);
      if (!faceTransform) {
        continue;
      }
      faces.push({
        depth: triangle.reduce((sum, vertex) => sum + vertex.depth, 0) / 3,
        id: `${panelIndex}-${i}`,
        points,
        shade: 0.12 * (1 - diffuse),
        transform: faceTransform,
      });
    }
    if (faces.length === 0) {
      continue;
    }
    panels.push({
      depth: faces.reduce((sum, face) => sum + face.depth, 0) / faces.length,
      faces,
      id: `${panelIndex}`,
      outline: vertices.map((vertex) => vertex.point),
    });
  }

  const result = panels.sort((a, b) => a.depth - b.depth);
  projectionCache.set(variant, result);
  return result;
};
