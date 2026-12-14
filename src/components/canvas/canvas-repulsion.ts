import type { Transition } from "framer-motion";
import { useMemo, useRef } from "react";
import type { useCanvasSession } from "@/context/canvas-session";
import type { ActiveDocument } from "@/hooks/use-canvas-interactions";
import { useViewportConfig } from "@/hooks/use-viewport-config";
import { REPULSION_TRANSITION, SPRING_PRESETS } from "@/lib/animation";
import type { CanvasLayout } from "@/lib/canvas-layout";
import type { FanConfig } from "@/lib/fan";
import {
  computeRepulsionOffsets,
  computeStackCardRepulsion,
  type RepulsionConfig,
} from "@/lib/repulsion";
import type { ArticleSource } from "@/types/article";
import type { CanvasState, Position } from "@/types/canvas";

const DOCUMENT_RETURN_TRANSITION: Transition = {
  ...SPRING_PRESETS.smooth,
  // Hold items at their repelled positions until BACKDROP_SPREAD_CLOSE (~110ms)
  // pulls the white sheet off the outer desk, so they visibly glide back in.
  delay: 0.12,
};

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
  const isReaderOpen = activeDocument !== null || session.articleOpen;
  const documentSource =
    activeDocument ??
    (session.articleOpen ? session.articleSource : pendingSource);
  const documentItemId = documentSource?.itemId ?? null;
  const sceneSourceId = state.expandedStackId ?? state.focusedItemId;
  const sourceId = documentItemId ?? sceneSourceId;
  // Document open/close has no camera pan, so use the same smooth spring as the
  // paper instead of the camera-synced easeOutCubic curve. On reader close,
  // delay the return until the shrinking white backdrop reveals the desk.
  const repulsionKindRef = useRef<"document-close" | "document-open" | "scene">(
    "scene"
  );
  const wasReaderOpenRef = useRef<boolean>(false);
  const lastSceneSourceRef = useRef<string | null>(sceneSourceId);
  if (isReaderOpen) {
    repulsionKindRef.current = "document-open";
    wasReaderOpenRef.current = true;
  } else if (pendingSource) {
    repulsionKindRef.current = "document-open";
    wasReaderOpenRef.current = false;
  } else if (wasReaderOpenRef.current) {
    repulsionKindRef.current = "document-close";
    wasReaderOpenRef.current = false;
  } else if (sceneSourceId !== lastSceneSourceRef.current) {
    repulsionKindRef.current = "scene";
  }
  lastSceneSourceRef.current = sceneSourceId;
  let transition: Transition = REPULSION_TRANSITION;
  if (repulsionKindRef.current === "document-open") {
    transition = SPRING_PRESETS.smooth;
  } else if (repulsionKindRef.current === "document-close") {
    transition = DOCUMENT_RETURN_TRANSITION;
  }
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
    const rawItems = computeRepulsionOffsets(
      state.items,
      stackRepulsion?.source ?? sourceId,
      config
    );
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
    fanConfig,
    layout.stackColumns,
    stackPages,
    effectiveRepulsionConfig,
    repulsionConfig,
    transition,
  ]);
  return { documentItemId, repulsion };
};
