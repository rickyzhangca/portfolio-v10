"use no memo";

import { useAtomValue, useSetAtom } from "jotai";
import { type RefObject, useCallback, useEffect, useRef } from "react";
import { measurePlaneClearance } from "@/cards/fun-project/paper-plane-clearance";
import {
  PLANE_NUDGE_X,
  PLANE_NUDGE_Y,
  prefersReducedMotion,
} from "@/cards/fun-project/paper-plane-shapes";
import {
  deskLampAtom,
  paperPlaneVariantAtom,
  planeClearanceAtom,
} from "@/context/atoms";

const MAX_RAISE_WAIT_MS = 140;
/** Safety release if a variant bake fails to load or the lamp turns off mid-fold. */
const MORPH_SAFETY_TIMEOUT_MS = 3800;
const FALLBACK_MORPH_MS = 320;

const rectsOverlap = (a: DOMRect, b: DOMRect) =>
  a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;

/**
 * Coordinates desk repulsion and non-popping bring-to-front whenever the
 * paper airplane's fold variant changes in the Playground:
 * - Parts surrounding items immediately (guaranteeing clearance for the full
 *   396 × 306 unfolded US Letter sheet).
 * - Raises the plane to the top once any higher overlapping items have parted.
 * - Holds the repulsion until `LitPaperPlane` finishes refolding onto its keel.
 */
export const usePlaneVariantMorph = (
  itemId: string,
  cardButtonRef: RefObject<HTMLDivElement | null>,
  onBringToFront: () => void
) => {
  const variant = useAtomValue(paperPlaneVariantAtom);
  const isLampOn = useAtomValue(deskLampAtom);
  const setPlaneClearance = useSetAtom(planeClearanceAtom);
  const lastVariantRef = useRef(variant);
  const activeRef = useRef<boolean>(false);
  const raiseRafRef = useRef<number>(0);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onBringToFrontRef = useRef(onBringToFront);
  onBringToFrontRef.current = onBringToFront;

  const stopTimers = useCallback(() => {
    if (raiseRafRef.current) {
      cancelAnimationFrame(raiseRafRef.current);
      raiseRafRef.current = 0;
    }
    if (safetyTimerRef.current !== null) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const releaseMorphClearance = useCallback(() => {
    activeRef.current = false;
    stopTimers();
    setPlaneClearance((current) =>
      current?.kind === "morph" ? null : current
    );
  }, [setPlaneClearance, stopTimers]);

  useEffect(() => {
    if (variant === lastVariantRef.current) {
      return;
    }
    lastVariantRef.current = variant;
    stopTimers();

    if (prefersReducedMotion()) {
      onBringToFrontRef.current();
      return;
    }

    const planeEl =
      cardButtonRef.current?.querySelector<HTMLElement>("[data-paper-plane]") ??
      null;
    const { higherBlockerFaces, offsets } = measurePlaneClearance(
      planeEl,
      variant,
      "sheet",
      isLampOn
    );
    activeRef.current = true;
    setPlaneClearance({
      centerOffset: { x: PLANE_NUDGE_X, y: PLANE_NUDGE_Y },
      itemId,
      kind: "morph",
      offsets,
    });

    if (higherBlockerFaces.length === 0 || !planeEl) {
      onBringToFrontRef.current();
    } else {
      const start = performance.now();
      const waitForClear = (now: number) => {
        const planeRect = planeEl.getBoundingClientRect();
        const stillBlocked = higherBlockerFaces.some((face) =>
          rectsOverlap(planeRect, face.getBoundingClientRect())
        );
        if (stillBlocked && now - start < MAX_RAISE_WAIT_MS) {
          raiseRafRef.current = requestAnimationFrame(waitForClear);
          return;
        }
        raiseRafRef.current = 0;
        onBringToFrontRef.current();
      };
      raiseRafRef.current = requestAnimationFrame(waitForClear);
    }

    safetyTimerRef.current = setTimeout(
      releaseMorphClearance,
      isLampOn ? MORPH_SAFETY_TIMEOUT_MS : FALLBACK_MORPH_MS
    );
  }, [
    cardButtonRef,
    isLampOn,
    itemId,
    releaseMorphClearance,
    setPlaneClearance,
    stopTimers,
    variant,
  ]);

  useEffect(
    () => () => {
      if (activeRef.current) {
        releaseMorphClearance();
      } else {
        stopTimers();
      }
    },
    [releaseMorphClearance, stopTimers]
  );

  return useCallback(
    (morphing: boolean) => {
      if (!activeRef.current) {
        return;
      }
      if (!morphing) {
        releaseMorphClearance();
      }
    },
    [releaseMorphClearance]
  );
};
