import {
  type ReactElement,
  type RefObject,
  Suspense,
  useEffect,
  useState,
} from "react";
import { isCompactViewport } from "@/lib/canvas-layout";

const loadCanvas = async (viewportWidth: number) => {
  // Choose before importing the canvas so Vite preloads the shared and
  // desktop-only dependencies in parallel rather than from item renders.
  if (isCompactViewport(viewportWidth)) {
    const { CompactApp } = await import("../app-compact");
    return <CompactApp viewportWidth={viewportWidth} />;
  }
  const { DesktopApp } = await import("../app-desktop");
  return <DesktopApp />;
};

// A lazy boundary delays the initial mount by React's Suspense retry throttle.
// Start the hidden desk as soon as its module resolves, under the root loader.
function CanvasApp() {
  const [width] = useState(() => window.innerWidth);
  const [result, setResult] = useState<
    ReactElement | { error: unknown } | null
  >(null);
  useEffect(() => {
    let cancelled = false;
    loadCanvas(width)
      .catch((error: unknown) => ({ error }))
      .then((value) => {
        if (!cancelled) {
          setResult(value);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [width]);
  if (result && "error" in result) {
    throw result.error;
  }
  return result;
}

interface RootCanvasProps {
  articleOpen: boolean;
  canvasWindowRef: RefObject<HTMLDivElement | null>;
  mossCoversDesk: boolean;
  showCanvas: boolean;
  showMossWorld: boolean;
  showTimeMachine: boolean;
}

export function renderRootCanvas({
  articleOpen,
  canvasWindowRef,
  mossCoversDesk,
  showCanvas,
  showMossWorld,
  showTimeMachine,
}: RootCanvasProps) {
  return (
    <div
      aria-hidden={
        !showCanvas || articleOpen || showTimeMachine || mossCoversDesk
      }
      className={showCanvas && !mossCoversDesk ? "fixed inset-0" : "hidden"}
      inert={!showCanvas || articleOpen || showTimeMachine || showMossWorld}
      ref={canvasWindowRef}
    >
      <Suspense fallback={null}>
        <CanvasApp />
      </Suspense>
    </div>
  );
}
