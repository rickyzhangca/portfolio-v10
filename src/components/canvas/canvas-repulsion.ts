import { useAtomValue } from "jotai";
import { useMemo, useRef } from "react";
import { planeClearanceAtom } from "@/context/atoms";
import type { useCanvasSession } from "@/context/canvas-session";
import type { ActiveDocument } from "@/hooks/use-canvas-interactions";
import { useViewportConfig } from "@/hooks/use-viewport-config";
import type { CanvasLayout } from "@/lib/canvas-layout";
import type { FanConfig } from "@/lib/fan";
import {
  computeRepulsionOffsets,
  computeStackCardRepulsion,
  type RepulsionConfig,
} from "@/lib/repulsion";
import type { ArticleSource } from "@/types/article";
import type { CanvasState, Position } from "@/types/canvas";
import {
  computePlaneClearanceOffsets,
  getRepulsionTransition,
  type RepulsionKind,
} from "./canvas-repulsion-plane";

interface CanvasRepulsionOptions {
  activeDocument: ActiveDocument;
  dimensions: { height: number; width: number };
  fanConfig: FanConfig;
  layout: CanvasLayout;
  pendingSource?: ArticleSource;
  repulsionConfig: RepulsionConfig;
  session: ReturnType<typeof useCanvasSession>;
  stackPages: Record<string, number>;
  state: CanvasState;
}

/** Each item's repulsion offsets, stable across unrelated state updates. */
export const useCanvasRepulsion = ({
  activeDocument,
  dimensions,
  fanConfig,
  layout,
  pendingSource,
  repulsionConfig,
  session,
  stackPages,
  state,
}: CanvasRepulsionOptions) => {
  const { effectiveRepulsionConfig } = useViewportConfig({
    baseRepulsionConfig: repulsionConfig,
    viewportDimensions: dimensions,
  });
  const planeClearance = useAtomValue(planeClearanceAtom);
  const isReaderOpen = activeDocument !== null || session.articleOpen;
  const documentSource =
    activeDocument ??
    (session.articleOpen ? session.articleSource : pendingSource);
  const documentItemId = documentSource?.itemId ?? null;
  const sceneSourceId = state.expandedStackId ?? state.focusedItemId;
  const sourceId = documentItemId ?? sceneSourceId;
  const activePlaneClearance = sourceId ? null : planeClearance;
  // Document open/close and plane hover/morph have no camera pan, so use the
  // smooth spring instead of the camera-synced easeOutCubic curve.
  const repulsionKindRef = useRef<RepulsionKind>("scene");
  const wasReaderOpenRef = useRef<boolean>(false);
  const wasPlaneHoverRef = useRef<boolean>(false);
  const lastSceneSourceRef = useRef<string | null>(sceneSourceId);
  if (isReaderOpen) {
    repulsionKindRef.current = "document-open";
    wasReaderOpenRef.current = true;
    wasPlaneHoverRef.current = false;
  } else if (pendingSource) {
    repulsionKindRef.current = "document-open";
    wasReaderOpenRef.current = false;
    wasPlaneHoverRef.current = false;
  } else if (wasReaderOpenRef.current) {
    repulsionKindRef.current = "document-close";
    wasReaderOpenRef.current = false;
    wasPlaneHoverRef.current = false;
  } else if (sceneSourceId !== lastSceneSourceRef.current) {
    repulsionKindRef.current = "scene";
    wasPlaneHoverRef.current = false;
  } else if (activePlaneClearance) {
    repulsionKindRef.current = "plane";
    wasPlaneHoverRef.current = activePlaneClearance.kind === "hover";
  } else if (wasPlaneHoverRef.current) {
    repulsionKindRef.current = "plane-hover-close";
    wasPlaneHoverRef.current = false;
  }
  lastSceneSourceRef.current = sceneSourceId;
  const transition = getRepulsionTransition(repulsionKindRef.current);
  // Preserve unchanged {x, y} offset references across unrelated state.items
  // updates (e.g. newly mounted folder cards measuring their height) so
  // React.memo(CanvasItemRenderer) does not re-render every sibling mid-flight.
  const stableRepulsionRef = useRef(new Map<string, Position>());
  const repulsion = useMemo(() => {
    const sourceItem = documentItemId
      ? state.items.get(documentItemId)
      : undefined;
    const config = documentSource ? effectiveRepulsionConfig : repulsionConfig;
    const stackRepulsion =
      documentSource && sourceItem?.kind === "stack"
        ? computeStackCardRepulsion({
            cardId: documentSource.cardId,
            columns: layout.stackColumns,
            config,
            fanConfig,
            page: stackPages[sourceItem.id] ?? 0,
            stack: sourceItem,
          })
        : null;
    const rawItems = sourceId
      ? computeRepulsionOffsets(
          state.items,
          stackRepulsion?.source ?? sourceId,
          config
        )
      : computePlaneClearanceOffsets(state.items, activePlaneClearance);
    const previous = stableRepulsionRef.current;
    const items = new Map<string, Position>();
    for (const [id, next] of rawItems) {
      const prior = previous.get(id);
      items.set(
        id,
        prior && prior.x === next.x && prior.y === next.y ? prior : next
      );
    }
    stableRepulsionRef.current = items;
    return {
      cards: stackRepulsion?.offsets,
      items,
      stackId: stackRepulsion?.source.itemId,
      transition,
    };
  }, [
    state.items,
    sourceId,
    documentItemId,
    documentSource,
    activePlaneClearance,
    fanConfig,
    layout.stackColumns,
    stackPages,
    effectiveRepulsionConfig,
    repulsionConfig,
    transition,
  ]);
  return { documentItemId, repulsion };
};
