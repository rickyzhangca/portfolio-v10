import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { PaperPlaneSurface } from "@/components/lighting/plane-renderer";
import {
  HOVER_LOCAL_POSE,
  PLANE_LANDING_DURATION_MS,
  PLANE_TAKEOFF_DURATION_MS,
  REST_LOCAL_POSE,
  sampleLandingFlight,
  sampleTakeoffFlight,
} from "@/lib/plane-flight";
import {
  applyDomFallback,
  measureDomFlightStart,
} from "./plane-flight-overlay-dom";
import { PlaneFlightFallback } from "./plane-flight-overlay-fallback";
import { renderGpuFrame } from "./plane-flight-overlay-gpu";
import { measureElementCenter } from "./plane-flight-overlay-support";
import type { PlaneFlightOverlayProps } from "./plane-flight-overlay-types";

export type {
  PlaneFlightMode,
  PlaneFlightOverlayProps,
} from "./plane-flight-overlay-types";

// Full-viewport portal for the approach and departure around Moss World.
export const PlaneFlightOverlay = ({
  initialPose = HOVER_LOCAL_POSE,
  mode,
  onAttached,
  onComplete,
  originRef,
  overlayRootRef,
  scale,
  startPoint,
  useGpu,
  variant,
}: PlaneFlightOverlayProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const domPlaneRef = useRef<HTMLDivElement | null>(null);
  const domShadowRef = useRef<HTMLDivElement | null>(null);
  const onAttachedRef = useRef(onAttached);
  onAttachedRef.current = onAttached;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    let startMs: number | null = null;
    const durationMs =
      mode === "takeoff"
        ? PLANE_TAKEOFF_DURATION_MS
        : PLANE_LANDING_DURATION_MS;
    const abort = new AbortController();

    let surface: PaperPlaneSurface | null = null;
    let rafId = 0;
    let finished = false;
    let notifiedAttached = false;
    let gpuFailed = !useGpu;
    let takeoffAnchor = startPoint;
    let domStart: ReturnType<typeof measureDomFlightStart> = null;

    const notifyAttached = () => {
      if (!notifiedAttached) {
        notifiedAttached = true;
        onAttachedRef.current?.();
      }
    };

    const drawFrame = (now: number) => {
      if (!(surface || gpuFailed)) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }
      if (startMs === null) {
        startMs = now;
        if (mode === "takeoff" && !useGpu) {
          takeoffAnchor = measureElementCenter(originRef.current, startPoint);
          domStart = measureDomFlightStart(originRef.current);
        }
      }
      const elapsedMs = Math.min(durationMs, Math.max(0, now - startMs));
      const rawT = durationMs > 0 ? elapsedMs / durationMs : 1;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);

      // During landing, re-measure the desk plane element live once visible so
      // the plane touches down on its exact resting center even after resize/pan.
      const anchor =
        mode === "landing"
          ? measureElementCenter(originRef.current, startPoint)
          : takeoffAnchor;

      const pose =
        mode === "takeoff"
          ? sampleTakeoffFlight(
              elapsedMs,
              anchor,
              { height: vh, width: vw },
              useGpu ? initialPose : REST_LOCAL_POSE,
              scale
            )
          : sampleLandingFlight(elapsedMs, anchor, { height: vh, width: vw });

      if (surface && !gpuFailed) {
        renderGpuFrame(surface, {
          anchor,
          element: originRef.current,
          mode,
          pose,
          rawT,
          scale,
          variant,
          vh,
          vw,
        });
        if (domPlaneRef.current) {
          domPlaneRef.current.style.opacity = "0";
        }
        if (domShadowRef.current) {
          domShadowRef.current.style.opacity = "0";
        }
        notifyAttached();
      } else if (gpuFailed) {
        applyDomFallback(
          pose,
          scale,
          domPlaneRef.current,
          domShadowRef.current,
          domStart,
          elapsedMs
        );
        notifyAttached();
      }

      if (elapsedMs >= durationMs) {
        if (!finished) {
          finished = true;
          onCompleteRef.current();
        }
        return;
      }
      rafId = requestAnimationFrame(drawFrame);
    };

    if (useGpu && canvasRef.current) {
      const targetCanvas = canvasRef.current;
      import("@/components/lighting/plane-renderer")
        .then(({ attachPaperPlane }) =>
          attachPaperPlane(targetCanvas, variant, abort.signal)
        )
        .then((attached) => {
          if (abort.signal.aborted || finished) {
            attached.destroy();
            return;
          }
          surface = attached;
          cancelAnimationFrame(rafId);
          drawFrame(performance.now());
        })
        .catch(() => {
          gpuFailed = true;
        });
    }

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      abort.abort();
      cancelAnimationFrame(rafId);
      surface?.destroy();
    };
  }, [initialPose, mode, originRef, scale, startPoint, useGpu, variant]);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60] overflow-hidden"
      data-plane-flight-overlay={mode}
      ref={overlayRootRef}
    >
      {useGpu ? (
        <canvas
          className="block h-full w-full"
          data-glass-skip=""
          ref={canvasRef}
        />
      ) : null}

      <PlaneFlightFallback
        planeRef={domPlaneRef}
        shadowRef={domShadowRef}
        variant={variant}
      />
    </div>,
    document.body
  );
};
