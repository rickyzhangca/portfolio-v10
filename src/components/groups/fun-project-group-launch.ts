"use no memo";

import { useAtom, useAtomValue } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { measurePlaneClearance } from "@/cards/fun-project/paper-plane-clearance";
import { warmMossWorld } from "@/components/moss-world/load-moss-world";
import {
  deskLampAtom,
  paperPlaneVariantAtom,
  planeClearanceAtom,
} from "@/context/atoms";
import { useCanvasSession } from "@/context/canvas-session";
import { PLANE_LAUNCH_HANDOFF_MS } from "@/lib/plane-flight";

const KEYBOARD_CLEARANCE_WAIT_MS = 95;

export function usePlaneLaunch(
  cardButtonRef: React.RefObject<HTMLDivElement | null>,
  onBringToFront?: () => void
) {
  const { openMossWorld } = useCanvasSession();
  const isLampOn = useAtomValue(deskLampAtom);
  const variant = useAtomValue(paperPlaneVariantAtom);
  const [planeClearance, setPlaneClearance] = useAtom(planeClearanceAtom);
  const planeClearanceRef = useRef(planeClearance);
  planeClearanceRef.current = planeClearance;
  const [planeLaunchTick, setPlaneLaunchTick] = useState(0);
  const launchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearanceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const clearTimeouts = useCallback(() => {
    if (clearanceTimeoutRef.current !== null) {
      clearTimeout(clearanceTimeoutRef.current);
      clearanceTimeoutRef.current = null;
    }
    if (launchTimeoutRef.current !== null) {
      clearTimeout(launchTimeoutRef.current);
      launchTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => clearTimeouts, [clearTimeouts]);

  const openFirstStation = useCallback(() => {
    const trigger = cardButtonRef.current;
    if (!(openMossWorld && trigger)) {
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      onBringToFront?.();
      openMossWorld(trigger);
      return;
    }
    if (
      launchTimeoutRef.current !== null ||
      clearanceTimeoutRef.current !== null
    ) {
      return;
    }
    warmMossWorld();
    const startTakeoff = () => {
      setPlaneLaunchTick((count) => count + 1);
      launchTimeoutRef.current = setTimeout(() => {
        launchTimeoutRef.current = null;
        // Raise while airborne so the returning plane touches down on top.
        onBringToFront?.();
        openMossWorld(trigger);
      }, PLANE_LAUNCH_HANDOFF_MS);
    };

    // If activated via keyboard/touch without prior hover, part any higher
    // overlapping items briefly before mounting the top-level takeoff overlay.
    if (planeClearanceRef.current === null) {
      const planeEl = trigger.querySelector<HTMLElement>("[data-paper-plane]");
      const { offsets } = measurePlaneClearance(
        planeEl,
        variant,
        "hover",
        isLampOn
      );
      if (offsets.size > 0) {
        setPlaneClearance({ kind: "hover", offsets });
        clearanceTimeoutRef.current = setTimeout(() => {
          clearanceTimeoutRef.current = null;
          startTakeoff();
        }, KEYBOARD_CLEARANCE_WAIT_MS);
        return;
      }
    }
    startTakeoff();
  }, [
    cardButtonRef,
    isLampOn,
    onBringToFront,
    openMossWorld,
    setPlaneClearance,
    variant,
  ]);
  return { openFirstStation, planeLaunchTick };
}
