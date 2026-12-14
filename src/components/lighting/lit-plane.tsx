import { useEffect, useRef } from "react";
import type { PaperPlaneVariant } from "@/lib/origami-plane";
import { buildPlaneMatrix } from "@/lib/plane-flight";
import { wakeLamp } from "./desk-lamp";
import { registerDeskCaster } from "./desk-proxies";
import { createPlaneMotion } from "./lit-plane-motion";
import {
  type LitPaperPlaneProps,
  PLANE_EYE_OFFSET_Y,
  PLANE_PERSPECTIVE,
  PLANE_SHADOW_MARGIN,
} from "./lit-plane-support";
import { runLitSurface } from "./lit-surface";
import { attachPaperPlane } from "./plane-renderer";
import { planeShadowCaster } from "./plane-shadow-outline";

export type { PlaneInteractionState } from "./lit-plane-support";

/**
 * Draws the resting/hovering 3D rigid-origami paper airplane on the desk in
 * WebGPU (4x MSAA + depth buffer + analytical Gaussian desk shadow + Cycles UV
 * maps & PRT), and plays a real-time unfold -> flat sheet -> refold transition
 * whenever `variant` changes.
 */
export const LitPaperPlane = ({
  interactionRef,
  onMorphChange,
  onReady,
  onSettledOnDesk,
  variant,
  wakeSignal,
}: LitPaperPlaneProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onMorphChangeRef = useRef(onMorphChange);
  const onReadyRef = useRef(onReady);
  const onSettledOnDeskRef = useRef(onSettledOnDesk);
  const selectedVariantRef = useRef(variant);
  const prepareVariantRef = useRef<
    ((variant: PaperPlaneVariant) => void) | null
  >(null);

  useEffect(() => {
    onMorphChangeRef.current = onMorphChange;
  }, [onMorphChange]);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    onSettledOnDeskRef.current = onSettledOnDesk;
  }, [onSettledOnDesk]);

  useEffect(() => {
    selectedVariantRef.current = variant;
    prepareVariantRef.current?.(variant);
  }, [variant]);

  useEffect(() => {
    if (wakeSignal > 0) {
      wakeLamp();
    }
  }, [wakeSignal]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const element = canvas?.parentElement;
    if (!(canvas && element)) {
      return;
    }

    const targetVariant = { current: selectedVariantRef.current };
    const motion = createPlaneMotion(
      interactionRef,
      targetVariant,
      (morphing) => onMorphChangeRef.current?.(morphing)
    );

    const caster = planeShadowCaster(motion);
    let ready = false;
    const unregister = registerDeskCaster(element, () =>
      ready && !interactionRef.current.away ? caster() : null
    );
    const stop = runLitSurface({
      attach: async (signal) => {
        const surface = await attachPaperPlane(
          canvas,
          motion.activeVariant,
          signal
        );
        if (!signal.aborted) {
          const prepareVariant = async (choice: PaperPlaneVariant) => {
            try {
              await surface.prepareVariant(choice);
              if (!signal.aborted && selectedVariantRef.current === choice) {
                targetVariant.current = choice;
                wakeLamp();
              }
            } catch (error) {
              if (!signal.aborted) {
                console.warn("Paper plane variant unavailable", error);
              }
            }
          };
          prepareVariantRef.current = prepareVariant;
          if (selectedVariantRef.current !== targetVariant.current) {
            prepareVariant(selectedVariantRef.current);
          }
        }
        return surface;
      },
      draw: (
        surface,
        { height, intensity, light, pixelScale, rig, shadows, width }
      ) => {
        const { away } = interactionRef.current;
        const spanW = width + PLANE_SHADOW_MARGIN * 2;
        const spanH = height + PLANE_SHADOW_MARGIN * 2;
        const cx = width * 0.5;
        const cy = height * 0.5;
        surface.render({
          bodyOpacity: away ? 0 : motion.pose.opacity,
          camera: { x: cx, y: cy + PLANE_EYE_OFFSET_Y, z: PLANE_PERSPECTIVE },
          fadeShadowBorder: true,
          foldProgress: motion.foldProgress,
          intensity,
          light,
          pixelHeight: Math.round(spanH * pixelScale),
          pixelWidth: Math.round(spanW * pixelScale),
          planePos: { x: cx + motion.pose.glide, y: cy, z: motion.pose.lift },
          rig,
          rotation: buildPlaneMatrix(0, motion.pose.pitch, motion.pose.roll),
          scale: 1,
          shadowMargin: PLANE_SHADOW_MARGIN,
          shadowOpacity: away ? 0 : motion.pose.shadowOpacity,
          shadows,
          variant: motion.activeVariant,
          viewport: {
            height: spanH,
            width: spanW,
            x: -PLANE_SHADOW_MARGIN,
            y: -PLANE_SHADOW_MARGIN,
          },
        });
        if (!away) {
          onSettledOnDeskRef.current?.();
        }
      },
      element,
      holdsEntrance: true,
      label: "Paper plane lighting",
      onReady: () => {
        ready = true;
        onReadyRef.current();
        wakeLamp();
      },
      overhang: PLANE_SHADOW_MARGIN,
      receiverHeight: () =>
        Math.max(0, motion.pose.lift) + 28 * motion.foldProgress,
      step: motion.step,
      warmOffscreen: true,
    });

    return () => {
      unregister();
      prepareVariantRef.current = null;
      stop();
    };
  }, [interactionRef]);

  return (
    <canvas
      className="pointer-events-none absolute max-w-none"
      data-glass-skip=""
      ref={canvasRef}
      style={{
        height: `calc(100% + ${PLANE_SHADOW_MARGIN * 2}px)`,
        left: -PLANE_SHADOW_MARGIN,
        top: -PLANE_SHADOW_MARGIN,
        width: `calc(100% + ${PLANE_SHADOW_MARGIN * 2}px)`,
      }}
    />
  );
};
