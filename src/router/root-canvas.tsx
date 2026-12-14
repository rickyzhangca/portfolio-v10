import { useStore } from "jotai";
import {
  type ReactElement,
  type RefObject,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { lightingModeAtom } from "@/context/atoms";
import { isCompactViewport } from "@/lib/canvas-layout";
import type { LightingMode } from "@/lib/lamp-config";

/** How long a resize must rest before the desk changes layout. */
export const CANVAS_RESIZE_SETTLE_MS = 200;

const loadCanvas = async (viewportWidth: number) => {
  // Choose before importing the canvas so Vite preloads the shared and
  // desktop-only dependencies in parallel rather than from item renders.
  if (isCompactViewport(viewportWidth)) {
    const { CompactApp } = await import("../app-compact");
    return <CompactApp key="compact" viewportWidth={viewportWidth} />;
  }
  const { DesktopApp } = await import("../app-desktop");
  return <DesktopApp key="desktop" />;
};

/**
 * The width the desk is laid out for. It changes only when a resize settles
 * across the compact breakpoint: each layout keeps one width for its whole
 * mount (scene positions and reveal rules must agree), so a change remounts
 * the other entry instead of re-deriving the layout.
 */
const useCanvasWidth = () => {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    let timer = 0;
    const settle = () => {
      const next = window.innerWidth;
      setWidth((current) =>
        isCompactViewport(current) === isCompactViewport(next) ? current : next
      );
    };
    const handleResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, CANVAS_RESIZE_SETTLE_MS);
    };
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.clearTimeout(timer);
    };
  }, []);
  return width;
};

/**
 * Phones never light the lamp, so a desk turning compact switches it off,
 * and one turning back to desktop gets the mode it had. Done as the new
 * entry arrives, so the old desk keeps its light until it is replaced.
 */
const useLampAcrossLayouts = () => {
  const store = useStore();
  const savedModeRef = useRef<LightingMode>("off");
  return useCallback(
    (compact: boolean) => {
      if (compact) {
        const mode = store.get(lightingModeAtom);
        if (mode !== "off") {
          savedModeRef.current = mode;
          store.set(lightingModeAtom, "off");
        }
      } else if (savedModeRef.current !== "off") {
        store.set(lightingModeAtom, savedModeRef.current);
        savedModeRef.current = "off";
      }
    },
    [store]
  );
};

// A lazy boundary delays the initial mount by React's Suspense retry throttle.
// Start the hidden desk as soon as its module resolves, under the root loader.
function CanvasApp() {
  const width = useCanvasWidth();
  const carryLamp = useLampAcrossLayouts();
  const [result, setResult] = useState<
    ReactElement | { error: unknown } | null
  >(null);
  useEffect(() => {
    let cancelled = false;
    loadCanvas(width)
      .catch((error: unknown) => ({ error }))
      .then((value) => {
        if (!cancelled) {
          if (!("error" in value)) {
            carryLamp(isCompactViewport(width));
          }
          setResult(value);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [carryLamp, width]);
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
