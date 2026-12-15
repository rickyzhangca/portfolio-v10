import {
  PLANE_EYE_OFFSET_Y,
  PLANE_PERSPECTIVE,
} from "@/components/lighting/lit-plane-support";
import {
  DEFAULT_PAPER_PLANE_VARIANT,
  type PaperPlaneVariant,
} from "@/lib/origami-plane";
import {
  buildPlaneHulls,
  computeSeparationVector,
  PLANE_ROTATED_AABB_WIDTH,
  PLANE_SHEET_HULL,
  planeLocalToWorldDelta,
  screenToPlaneLocal,
} from "@/lib/plane-clearance";
import { convexHull, type OutlinePoint } from "@/lib/plane-outline";
import type { Position } from "@/types/canvas";

// Clearance stays conservative in the original card-space envelope; the DOM
// artwork and its pointer hit area use the newly projected folded mesh.
const CLEARANCE_SILHOUETTES: Record<PaperPlaneVariant, string> = {
  arrowhead: "322,116 142,22.5 94,41 115,116 94,191 142,209.5",
  "basic-dart": "410,116 35,37 6,42 18,116 6,190 35,195",
};

const MATRIX_PATTERN = /^matrix(3d)?\(([^)]+)\)$/u;
const LIT_CAMERA = { eyeOffsetY: PLANE_EYE_OFFSET_Y, eyeZ: PLANE_PERSPECTIVE };

export interface PlaneClearanceResult {
  higherBlockerFaces: HTMLElement[];
  offsets: Map<string, Position>;
}

const hullCache = new Map<
  string,
  {
    hover: readonly OutlinePoint[];
    pushHover: readonly OutlinePoint[];
    rest: readonly OutlinePoint[];
  }
>();

const getVariantHulls = (variant: PaperPlaneVariant, isLit: boolean) => {
  const key = `${variant}:${isLit}`;
  const cached = hullCache.get(key);
  if (cached) {
    return cached;
  }
  const entry = buildPlaneHulls(
    variant,
    CLEARANCE_SILHOUETTES[variant],
    isLit ? LIT_CAMERA : null
  );
  hullCache.set(key, entry);
  return entry;
};

const isItemAbove = (candidate: HTMLElement, planeItem: HTMLElement) => {
  const diff = Number(candidate.style.zIndex) - Number(planeItem.style.zIndex);
  return diff === 0
    ? planeItem.compareDocumentPosition(candidate) ===
        Node.DOCUMENT_POSITION_FOLLOWING
    : diff > 0;
};

const readRepulsionOffset = (itemRoot: HTMLElement): Position => {
  const outer = itemRoot.firstElementChild;
  if (!(outer instanceof HTMLElement)) {
    return { x: 0, y: 0 };
  }
  const match = MATRIX_PATTERN.exec(getComputedStyle(outer).transform);
  if (!match) {
    return { x: 0, y: 0 };
  }
  const parts = match[2].split(",").map(Number);
  const index = match[1] ? 12 : 4;
  return { x: parts[index] || 0, y: parts[index + 1] || 0 };
};

/**
 * Computes minimum per-item world repulsion offsets for desk items overlapping
 * the paper plane:
 * - `"hover"`: tests ONLY higher-z items against the exact folded silhouette
 *   (non-contacting items stay completely still), then nudges blockers just
 *   clear of the levitating plane.
 * - `"sheet"`: computes clearance against the unfolded 396 × 306 flat sheet
 *   for all neighbouring items, and lists higher-z faces currently over the
 *   plane so bring-to-front can wait until they part.
 */
export const measurePlaneClearance = (
  planeEl: HTMLElement | null,
  variant: PaperPlaneVariant = DEFAULT_PAPER_PLANE_VARIANT,
  mode: "hover" | "sheet" = "hover",
  isLit = true
): PlaneClearanceResult => {
  const offsets = new Map<string, Position>();
  const higherBlockerFaces: HTMLElement[] = [];
  if (!planeEl) {
    return { higherBlockerFaces, offsets };
  }
  const myItem = planeEl.closest<HTMLElement>(".canvas-entrance-item");
  const scene = myItem?.parentElement;
  if (!(myItem && scene)) {
    return { higherBlockerFaces, offsets };
  }
  const planeRect = planeEl.getBoundingClientRect();
  const scale = planeRect.width / PLANE_ROTATED_AABB_WIDTH;
  if (!(planeRect.width > 1 && planeRect.height > 1 && scale > 0.05)) {
    return { higherBlockerFaces, offsets };
  }
  const cx = planeRect.left + planeRect.width * 0.5;
  const cy = planeRect.top + planeRect.height * 0.5;
  const { hover, pushHover, rest } = getVariantHulls(variant, isLit);
  const testHull = mode === "hover" ? hover : PLANE_SHEET_HULL;
  const pushHull = mode === "hover" ? pushHover : PLANE_SHEET_HULL;

  for (const child of scene.children) {
    if (
      !(child instanceof HTMLElement) ||
      child === myItem ||
      !child.classList.contains("canvas-entrance-item")
    ) {
      continue;
    }
    const above = isItemAbove(child, myItem);
    if (mode === "hover" && !above) {
      continue;
    }
    const itemId = child.dataset.canvasItemId;
    if (!itemId) {
      continue;
    }
    const rep = readRepulsionOffset(child);
    const points: OutlinePoint[] = [];
    const faces: HTMLElement[] = [];
    for (const face of child.querySelectorAll<HTMLElement>(
      "[data-desk-face]"
    )) {
      const rect = face.getBoundingClientRect();
      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        getComputedStyle(face).visibility === "hidden"
      ) {
        continue;
      }
      faces.push(face);
      const l = rect.left - rep.x * scale;
      const r = rect.right - rep.x * scale;
      const t = rect.top - rep.y * scale;
      const b = rect.bottom - rep.y * scale;
      points.push(
        screenToPlaneLocal(l, t, cx, cy, scale),
        screenToPlaneLocal(r, t, cx, cy, scale),
        screenToPlaneLocal(r, b, cx, cy, scale),
        screenToPlaneLocal(l, b, cx, cy, scale)
      );
    }
    if (points.length < 3) {
      continue;
    }
    const itemHull = convexHull(points);
    if (above && computeSeparationVector(rest, itemHull)) {
      higherBlockerFaces.push(...faces);
    }
    if (!computeSeparationVector(testHull, itemHull)) {
      continue;
    }
    const mtv = computeSeparationVector(pushHull, itemHull);
    if (mtv) {
      offsets.set(itemId, planeLocalToWorldDelta(mtv[0], mtv[1]));
    }
  }
  return { higherBlockerFaces, offsets };
};
