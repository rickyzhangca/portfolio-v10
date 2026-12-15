"use no memo";

import { useCallback, useEffect, useRef } from "react";
import { wakeLamp } from "@/components/lighting/desk-lamp";
import { PLANE_LANDING_DELAY_MS, REST_LOCAL_POSE } from "@/lib/plane-flight";
import type { usePaperPlaneCore } from "./paper-plane-core";
import { prefersReducedMotion } from "./paper-plane-shapes";

// Takeoff, landing and pointer handling on top of the plane's core state.
export const usePaperPlaneFlight = (
  core: ReturnType<typeof usePaperPlaneCore>
) => {
  const {
    away,
    awaitingDeskHandoffRef,
    clearHandoffSafetyTimer,
    clearHoverClearance,
    clearLandingTimer,
    finalizeLandingHandoff,
    flight,
    flightCounterRef,
    handoffSafetyTimerRef,
    interactionRef,
    isLit,
    landingScheduledRef,
    lastStartPointRef,
    landingTimerRef,
    mossWorldOpen,
    mossWorldPhase,
    setAway,
    setFlight,
    setHovered,
    wake,
  } = core;
  const visitedMossRef = useRef<boolean>(false);

  useEffect(() => {
    if (mossWorldOpen && mossWorldPhase !== "exiting") {
      visitedMossRef.current = true;
    }
    const startLanding = () => {
      visitedMossRef.current = false;
      landingScheduledRef.current = true;
      flightCounterRef.current += 1;
      setFlight({
        id: flightCounterRef.current,
        initialPose: REST_LOCAL_POSE,
        mode: "landing",
        startPoint: lastStartPointRef.current,
      });
    };

    if (mossWorldPhase === "exiting" && away && !landingScheduledRef.current) {
      if (prefersReducedMotion()) {
        visitedMossRef.current = false;
        interactionRef.current.away = false;
        setAway(false);
        setFlight(null);
        wake();
        return;
      }
      landingScheduledRef.current = true;
      clearLandingTimer();
      landingTimerRef.current = setTimeout(() => {
        landingTimerRef.current = null;
        startLanding();
      }, PLANE_LANDING_DELAY_MS);
      return;
    }

    if (
      !mossWorldOpen &&
      mossWorldPhase === null &&
      away &&
      flight === null &&
      !landingScheduledRef.current
    ) {
      // The DOM Moss view closes without a camera descent to cue the plane.
      if (visitedMossRef.current && !prefersReducedMotion()) {
        startLanding();
        return;
      }
      visitedMossRef.current = false;
      interactionRef.current.away = false;
      setAway(false);
      wake();
    }
  }, [
    away,
    clearLandingTimer,
    flight,
    mossWorldOpen,
    mossWorldPhase,
    wake,
    lastStartPointRef.current,
    landingScheduledRef.current,
    interactionRef.current,
    landingScheduledRef,
    flightCounterRef.current,
    setFlight,
    setAway,
    landingTimerRef,
    flightCounterRef,
  ]);

  const handleFlightAttached = useCallback(() => {
    if (!interactionRef.current.away) {
      interactionRef.current.away = true;
      interactionRef.current.takeoffPose = null;
      clearHoverClearance();
      setHovered(false);
      setAway(true);
      wake();
    }
  }, [clearHoverClearance, wake, setHovered, setAway, interactionRef]);

  const handleFlightComplete = useCallback(() => {
    setFlight((current) => {
      if (!current) {
        return null;
      }
      if (current.mode === "landing") {
        landingScheduledRef.current = false;
        interactionRef.current.away = false;
        setAway(false);
        wakeLamp();
        wake();
        if (isLit) {
          // Hold the overlay's final resting frame until `LitPaperPlane`
          // submits its visible `!away` WebGPU frame, then hide & unmount
          // inside that exact composite frame so zero frames flicker!
          awaitingDeskHandoffRef.current = true;
          clearHandoffSafetyTimer();
          handoffSafetyTimerRef.current = setTimeout(
            finalizeLandingHandoff,
            120
          );
          return current;
        }
        return null;
      }
      // On takeoff completion, keep `away = true` until Moss World descends
      // and the landing flight brings the plane back to the desk!
      return null;
    });
  }, [
    clearHandoffSafetyTimer,
    finalizeLandingHandoff,
    isLit,
    wake,
    landingScheduledRef,
    setFlight,
    interactionRef.current,
    setAway,
    handoffSafetyTimerRef, // Hold the overlay's final resting frame until `LitPaperPlane`
    // submits its visible `!away` WebGPU frame, then hide & unmount
    // inside that exact composite frame so zero frames flicker!
    awaitingDeskHandoffRef,
  ]);

  return {
    handleFlightAttached,
    handleFlightComplete,
  };
};
