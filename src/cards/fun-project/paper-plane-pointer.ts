"use no memo";

import { type PointerEvent, useCallback } from "react";
import { getPressedPlanePose } from "@/lib/plane-flight";
import { measurePlaneClearance } from "./paper-plane-clearance";
import type { usePaperPlaneCore } from "./paper-plane-core";
import { loadPlaneFlightOverlay } from "./paper-plane-lazy";
import { prefersReducedMotion } from "./paper-plane-shapes";

const HOVER_CLEARANCE_HEAD_START_S = 0.06;

// Hover and press handling on top of the plane's core state.
export const usePaperPlanePointer = (
  core: ReturnType<typeof usePaperPlaneCore>,
  onWarmProjects: (() => void) | undefined
) => {
  const {
    away,
    clearHoverClearance,
    flight,
    interactionRef,
    isLit,
    planeRef,
    setHovered,
    setPlaneClearance,
    setPressed,
    variant,
    wake,
  } = core;
  const handlePointerEnter = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      onWarmProjects?.();
      loadPlaneFlightOverlay().catch(() => undefined);
      if (event.pointerType === "touch" || away || flight !== null) {
        return;
      }
      if (!prefersReducedMotion()) {
        const { offsets } = measurePlaneClearance(
          planeRef.current,
          variant,
          "hover",
          isLit
        );
        if (offsets.size > 0) {
          interactionRef.current.hoverDelaySec = HOVER_CLEARANCE_HEAD_START_S;
          setPlaneClearance((current) =>
            current?.kind === "morph" ? current : { kind: "hover", offsets }
          );
        } else {
          interactionRef.current.hoverDelaySec = 0;
        }
      }
      interactionRef.current.hovered = true;
      setHovered(true);
      wake();
    },
    [
      away,
      flight,
      isLit,
      onWarmProjects,
      planeRef,
      setHovered,
      setPlaneClearance,
      variant,
      wake,
      interactionRef,
    ]
  );

  const handlePointerLeave = useCallback(() => {
    interactionRef.current.hovered = false;
    interactionRef.current.hoverDelaySec = 0;
    interactionRef.current.pressedPose = null;
    setHovered(false);
    setPressed(false);
    if (flight === null && interactionRef.current.takeoffPose === null) {
      clearHoverClearance();
    }
    wake();
  }, [
    clearHoverClearance,
    flight,
    wake,
    setPressed,
    setHovered,
    interactionRef,
  ]);

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 || away || flight !== null) {
        return;
      }
      const interaction = interactionRef.current;
      interaction.pressedPose ??= getPressedPlanePose(interaction.livePose);
      setPressed(true);
      wake();
    },
    [away, flight, wake, setPressed, interactionRef]
  );

  return { handlePointerDown, handlePointerEnter, handlePointerLeave };
};
