import { useAtomValue } from "jotai";
import {
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { SwagCoverCardContent } from "@/cards/registry";
import { holdFolderReadiness } from "@/components/lighting/folder-readiness";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { deskLampAtom } from "@/context/atoms";
import { useCanvasSession } from "@/context/canvas-session";
import {
  BAG_HEIGHT,
  BAG_RADIUS,
  BAG_TITLE_SIZE,
  BAG_WIDTH,
} from "@/lib/swag-bag";
import { tw } from "@/lib/utils";
import { BagAtlasError, getBagTiles } from "./bag-preview";
import { SwagBagContext } from "./swag-bag-context";
import type { SwagBagController } from "./swag-bag-controller";
import { FallbackBag } from "./swag-cover-card-fallback";
import { useBagStartup } from "./use-bag-startup";

interface SwagCoverCardProps {
  content: SwagCoverCardContent;
}

/** The first view waits this long at most for the bag's first frame. */
const READY_TIMEOUT_MS = 1500;
const TITLE_FONT = `700 ${BAG_TITLE_SIZE}px Allo`;

const loadController = () => import("./swag-bag-controller");

const SwagCoverCardComponent = ({ content }: SwagCoverCardProps) => {
  const { backCanvas, isExpanded, isPeeking, swags } =
    useContext(SwagBagContext);
  const isLampOn = useAtomValue(deskLampAtom);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<SwagBagController | null>(null);
  const [status, setStatus] = useState<"lost" | "pending" | "ready">("pending");
  const [atlasFailed, setAtlasFailed] = useState(false);
  const { mossWorldOpen = false } = useCanvasSession();
  const paused = useRef(mossWorldOpen);
  const start = useBagStartup(rootRef, isExpanded || isPeeking, mossWorldOpen);
  const tiles = useMemo(() => getBagTiles(swags), [swags]);
  const isExpandedRef = useRef(isExpanded);
  isExpandedRef.current = isExpanded;
  const isPeekingRef = useRef(isPeeking);
  isPeekingRef.current = isPeeking;
  const isLampOnRef = useRef(isLampOn);
  isLampOnRef.current = isLampOn;
  const backCanvasRef = useRef(backCanvas);
  backCanvasRef.current = backCanvas;

  useLayoutEffect(() => {
    paused.current = mossWorldOpen;
    controllerRef.current?.setPaused(mossWorldOpen);
  }, [mossWorldOpen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!(canvas && root && start)) {
      return;
    }
    let active = true;
    let controller: SwagBagController | null = null;
    const releaseReadiness =
      start === "visible" ? holdFolderReadiness() : () => undefined;
    const timeout = window.setTimeout(releaseReadiness, READY_TIMEOUT_MS);
    const fontsReady = document.fonts
      ? Promise.race([
          document.fonts.load(TITLE_FONT),
          new Promise((resolve) => window.setTimeout(resolve, 800)),
        ])
      : Promise.resolve();

    Promise.all([loadController(), fontsReady])
      .then(([{ startSwagBag }]) =>
        startSwagBag({
          canvas,
          isOpen: () => isExpandedRef.current,
          isPaused: () => paused.current,
          onLost: () => {
            if (active) {
              setStatus("lost");
            }
          },
          onReady: () => {
            releaseReadiness();
            if (active) {
              setStatus("ready");
            }
          },
          print: { title: content.content },
          root,
          tiles,
        })
      )
      .then((started) => {
        if (!active) {
          started.destroy();
          return;
        }
        controller = started;
        controllerRef.current = started;
        started.setLamp(isLampOnRef.current);
        started.setBackCanvas(backCanvasRef.current);
        started.setPeek(isPeekingRef.current && !isExpandedRef.current);
      })
      .catch((error: unknown) => {
        // No WebGL2 (or a sticker failed to decode): keep the plain bag.
        releaseReadiness();
        if (active) {
          console.warn("Swag bag renderer unavailable", error);
          setAtlasFailed(error instanceof BagAtlasError);
          setStatus("lost");
        }
      });

    return () => {
      active = false;
      window.clearTimeout(timeout);
      releaseReadiness();
      controller?.destroy();
      controllerRef.current = null;
    };
  }, [content.content, start, tiles]);

  useEffect(() => {
    controllerRef.current?.setOpen(isExpanded);
  }, [isExpanded]);

  useEffect(() => {
    controllerRef.current?.setLamp(isLampOn);
  }, [isLampOn]);

  useEffect(() => {
    controllerRef.current?.setBackCanvas(backCanvas);
  }, [backCanvas]);

  useEffect(() => {
    controllerRef.current?.setPeek(isPeeking && !isExpanded);
  }, [isExpanded, isPeeking]);

  const isLit = status === "ready";

  return (
    <div
      className="relative h-full w-full"
      data-lamp-contact={isLampOn ? "" : undefined}
      data-lamp-shadow={isLampOn ? LAMP_LIFT.bag : undefined}
      data-swag-bag={status}
      ref={rootRef}
      style={{ borderRadius: BAG_RADIUS }}
    >
      {isLampOn ? null : (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 shadow-[0_0.5px_1px_rgba(20,16,10,0.22),0_6px_14px_-4px_rgba(20,16,10,0.28)]"
          style={{ borderRadius: BAG_RADIUS }}
        />
      )}
      <span className="sr-only">{content.content}</span>
      <div
        className={tw("absolute inset-0", isLit && "opacity-0")}
        data-snapshot-hidden={isLit ? "" : undefined}
      >
        <FallbackBag
          atlasFailed={atlasFailed}
          tiles={start ? tiles : []}
          title={content.content}
        />
      </div>
      <canvas
        aria-hidden
        className={tw(
          "pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-300",
          isLit ? "opacity-100" : "opacity-0"
        )}
        height={BAG_HEIGHT}
        ref={canvasRef}
        width={BAG_WIDTH}
      />
    </div>
  );
};

export const SwagCoverCard = memo(SwagCoverCardComponent);
