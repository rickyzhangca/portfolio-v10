import type { Transition } from "framer-motion";
import type { PlaneClearance } from "@/context/atoms";
import { REPULSION_TRANSITION, SPRING_PRESETS } from "@/lib/animation";
import { computeRepulsionOffsets, type RepulsionConfig } from "@/lib/repulsion";
import type { CanvasItem, Position } from "@/types/canvas";

export type RepulsionKind =
  | "document-close"
  | "document-open"
  | "plane-hover-close"
  | "plane"
  | "scene";

const DOCUMENT_RETURN_TRANSITION: Transition = {
  ...SPRING_PRESETS.smooth,
  // Hold items at their repelled positions until BACKDROP_SPREAD_CLOSE (~110ms)
  // pulls the white sheet off the outer desk, so they visibly glide back in.
  delay: 0.12,
};

const PLANE_HOVER_RETURN_TRANSITION: Transition = {
  ...SPRING_PRESETS.smooth,
  // Let the levitating paper plane drop back onto the desk before nudged
  // blockers glide back over it.
  delay: 0.14,
};

const PLANE_MORPH_REPULSION: RepulsionConfig = {
  radiusPx: 920,
  strengthPx: 220,
};

export const getRepulsionTransition = (kind: RepulsionKind): Transition => {
  if (kind === "document-open" || kind === "plane") {
    return SPRING_PRESETS.smooth;
  }
  if (kind === "document-close") {
    return DOCUMENT_RETURN_TRANSITION;
  }
  if (kind === "plane-hover-close") {
    return PLANE_HOVER_RETURN_TRANSITION;
  }
  return REPULSION_TRANSITION;
};

/** Computes desk offsets when the paper plane clears blockers or refolds. */
export const computePlaneClearanceOffsets = (
  items: Map<string, CanvasItem>,
  clearance: PlaneClearance
): Map<string, Position> => {
  if (!clearance) {
    return new Map();
  }
  if (clearance.kind === "hover") {
    const offsets = new Map<string, Position>();
    for (const id of items.keys()) {
      offsets.set(id, clearance.offsets.get(id) ?? { x: 0, y: 0 });
    }
    return offsets;
  }
  const planeItem = items.get(clearance.itemId);
  const width =
    (planeItem?.kind === "funstack" ? planeItem.card.size.width : 416) ?? 416;
  const height =
    (planeItem?.kind === "funstack" ? planeItem.card.size.height : 232) ?? 232;
  const source = planeItem
    ? {
        center: {
          x: planeItem.position.x + width / 2 + clearance.centerOffset.x,
          y: planeItem.position.y + height / 2 + clearance.centerOffset.y,
        },
        itemId: clearance.itemId,
      }
    : clearance.itemId;
  const offsets = computeRepulsionOffsets(items, source, PLANE_MORPH_REPULSION);
  for (const [id, mtv] of clearance.offsets) {
    offsets.set(id, mtv);
  }
  return offsets;
};
