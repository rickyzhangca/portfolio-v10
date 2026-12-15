import { type Ref, useId } from "react";
import type { PaperPlaneVariant } from "@/lib/origami-plane";
import { PLANE_HEIGHT, PLANE_WIDTH } from "@/lib/origami-plane";
import { PaperPlaneArtworkContents } from "./paper-plane-artwork";
import { DOM_REST_SHADOW_BLUR } from "./paper-plane-dom-pose";
import { PaperPlaneShadowContents } from "./paper-plane-svg";

// DOM flight draws the same folded artwork as the desk.
export const PlaneFlightFallback = ({
  planeRef,
  shadowRef,
  variant,
}: {
  planeRef: Ref<HTMLDivElement>;
  shadowRef: Ref<HTMLDivElement>;
  variant: PaperPlaneVariant;
}) => {
  const id = useId();
  return (
    <>
      <div
        className="absolute top-0 left-0 will-change-transform"
        ref={shadowRef}
        style={{ height: PLANE_HEIGHT, opacity: 0, width: PLANE_WIDTH }}
      >
        <svg
          aria-hidden="true"
          className="overflow-visible"
          height={PLANE_HEIGHT}
          viewBox={`0 0 ${PLANE_WIDTH} ${PLANE_HEIGHT}`}
          width={PLANE_WIDTH}
        >
          <PaperPlaneShadowContents
            blur={DOM_REST_SHADOW_BLUR}
            id={`${id}-shadow-blur`}
            variant={variant}
          />
        </svg>
      </div>
      <div
        className="absolute top-0 left-0 will-change-transform"
        ref={planeRef}
        style={{ height: PLANE_HEIGHT, opacity: 0, width: PLANE_WIDTH }}
      >
        <svg
          aria-hidden="true"
          className="overflow-visible"
          height={PLANE_HEIGHT}
          viewBox={`0 0 ${PLANE_WIDTH} ${PLANE_HEIGHT}`}
          width={PLANE_WIDTH}
        >
          <PaperPlaneArtworkContents idPrefix={id} variant={variant} />
        </svg>
      </div>
    </>
  );
};
