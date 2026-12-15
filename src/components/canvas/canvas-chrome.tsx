import { Suspense } from "react";
import { tw } from "@/lib/utils";
import { CanvasCloseButton } from "./canvas-close-button";
import { CanvasExperienceNotice } from "./canvas-experience-notice";
import { CanvasControls } from "./canvas-lazy";
import type { CanvasSceneState } from "./canvas-scene-view";

/**
 * The fixed controls over the scene: the desktop toolbar, the experience
 * notice and the touch Close button.
 */
export const renderCanvasChrome = ({
  controlsHidden,
  entrance,
  handleCloseClick,
  isContentOpen,
  isCoarsePointer,
  lightweight,
  lightingMode,
  session,
  showCloseButton,
  toolbarHiddenBy,
}: CanvasSceneState) => (
  <>
    {lightweight ? null : (
      <div
        className={tw(
          "canvas-entrance-chrome relative z-50",
          controlsHidden && "pointer-events-none",
          session.timeMachineOpen && "invisible"
        )}
        data-controls-hidden={controlsHidden ? "" : undefined}
        data-controls-map-return={
          !controlsHidden && toolbarHiddenBy === "map" ? "" : undefined
        }
        inert={
          entrance === "waiting" ||
          isContentOpen ||
          session.timeMachineOpen ||
          session.mossWorldOpen
        }
      >
        <Suspense fallback={null}>
          <CanvasControls />
        </Suspense>
      </div>
    )}
    <CanvasExperienceNotice
      entrance={entrance}
      hidden={controlsHidden || session.timeMachineOpen === true}
      lightingMode={lightingMode}
      lightweight={lightweight}
    />
    <CanvasCloseButton
      available={isCoarsePointer && entrance === "done"}
      onClick={handleCloseClick}
      show={showCloseButton}
    />
  </>
);
