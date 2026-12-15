"use no memo";

import { Suspense, useContext, useId } from "react";
import { LampDeskContext } from "@/components/lighting/use-lamp-desk";
import {
  PLANE_HEIGHT,
  PLANE_REST_ROTATE_DEG,
  PLANE_WIDTH,
} from "@/lib/origami-plane";
import { usePaperPlaneCore } from "./paper-plane-core";
import { getDomBodyAnimate, getDomShadowAnimate } from "./paper-plane-dom-pose";
import { usePaperPlaneFlight } from "./paper-plane-flight";
import { getPlaneHitClipPath, PLANE_HIT_OVERHANG_PX } from "./paper-plane-hit";
import { usePaperPlaneLaunch } from "./paper-plane-launch";
import { PlaneFlightOverlay } from "./paper-plane-lazy";
import { usePaperPlanePointer } from "./paper-plane-pointer";
import { PLANE_NUDGE_X, PLANE_NUDGE_Y } from "./paper-plane-shapes";
import { PaperPlaneBody, PaperPlaneShadow } from "./paper-plane-svg";

interface PaperPlaneCardProps {
  /** Current canvas zoom scale so full-viewport flight matches the desk 1:1. */
  canvasScale?: number;
  /** Incremented by FunProjectGroup each time the user clicks to take off. */
  launchTick?: number;
  onMeasure?: (height: number) => void;
  /** Notifies FunProjectGroup when variant unfold/refold starts or settles. */
  onMorphChange?: (morphing: boolean) => void;
  onWarmProjects?: () => void;
  /** Optional responsive card size (narrows cleanly on compact phone screens). */
  size?: { height?: number; width?: number };
}

export const PaperPlaneCard = ({
  canvasScale = 1,
  launchTick = 0,
  onMeasure,
  onMorphChange,
  onWarmProjects,
  size,
}: PaperPlaneCardProps) => {
  const core = usePaperPlaneCore(launchTick, onMeasure);
  const {
    away,
    flight,
    handleLitReady,
    handleLitSettledOnDesk,
    hovered,
    interactionRef,
    isLampOn,
    isLit,
    overlayRootRef,
    planeRef,
    pressed,
    ref,
    variant,
    wakeSignal,
  } = core;
  const desk = useContext(LampDeskContext);
  usePaperPlaneLaunch(core, launchTick);
  const { handleFlightAttached, handleFlightComplete } =
    usePaperPlaneFlight(core);
  const { handlePointerDown, handlePointerEnter, handlePointerLeave } =
    usePaperPlanePointer(core, onWarmProjects);
  const id = useId();
  const shadowBlurId = `${id}-shadow-blur`;

  const domElevated = hovered && !away;
  const domHidden = isLit || away;
  const domBodyAnimate = getDomBodyAnimate(domElevated, pressed && !away);
  const domShadowAnimate = getDomShadowAnimate(domElevated, pressed && !away);

  const fitScale =
    size?.width && size.width < PLANE_WIDTH ? size.width / PLANE_WIDTH : 1;
  const outerW = Math.round(PLANE_WIDTH * fitScale);
  const outerH = Math.round(PLANE_HEIGHT * fitScale);

  return (
    <div
      className="relative"
      ref={ref}
      style={{
        height: outerH,
        transform: `translate(${PLANE_NUDGE_X}px, ${PLANE_NUDGE_Y}px)`,
        width: outerW,
      }}
    >
      <div
        className="origin-top-left"
        style={{
          height: PLANE_HEIGHT,
          transform: fitScale === 1 ? undefined : `scale(${fitScale})`,
          width: PLANE_WIDTH,
        }}
      >
        <div
          className="pointer-events-none relative origin-center"
          data-paper-plane=""
          onPointerDown={handlePointerDown}
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          ref={planeRef}
          style={{
            height: PLANE_HEIGHT,
            perspective: 1000,
            transform: `rotate(${PLANE_REST_ROTATE_DEG}deg)`,
            width: PLANE_WIDTH,
          }}
        >
          {/* The only element taking pointer input: shaped like this variant's
            paper, grown to cover the levitated pose while hovered. */}
          <div
            aria-hidden="true"
            className="pointer-events-auto absolute"
            data-paper-plane-hit=""
            style={{
              clipPath: getPlaneHitClipPath(variant, hovered && !away, isLit),
              inset: -PLANE_HIT_OVERHANG_PX,
            }}
          />

          <PaperPlaneShadow
            animate={domShadowAnimate}
            elevated={domElevated}
            hidden={domHidden}
            shadowBlurId={shadowBlurId}
            variant={variant}
          />

          <PaperPlaneBody
            animate={domBodyAnimate}
            hidden={domHidden}
            idPrefix={id}
            variant={variant}
          />

          {desk ? (
            <desk.LitPaperPlane
              interactionRef={interactionRef}
              onMorphChange={onMorphChange}
              onReady={handleLitReady}
              onSettledOnDesk={handleLitSettledOnDesk}
              variant={variant}
              wakeSignal={wakeSignal}
            />
          ) : null}

          {flight === null ? null : (
            <Suspense fallback={null}>
              <PlaneFlightOverlay
                initialPose={flight.initialPose}
                key={flight.id}
                mode={flight.mode}
                onAttached={handleFlightAttached}
                onComplete={handleFlightComplete}
                originRef={planeRef}
                overlayRootRef={overlayRootRef}
                scale={canvasScale * fitScale}
                startPoint={flight.startPoint}
                useGpu={isLampOn}
                variant={variant}
              />
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
};

PaperPlaneCard.displayName = "PaperPlaneCard";
