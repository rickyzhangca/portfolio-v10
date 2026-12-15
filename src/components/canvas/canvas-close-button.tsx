import { ArrowLeftIcon } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  READER_BACK_BUTTON_CLASS,
  READER_GLASS_MATERIAL,
} from "@/components/documents/reader-toolbar";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { whenPageIdle } from "@/hooks/page-idle";
import { tw } from "@/lib/utils";

/**
 * The Close button ignores clicks this soon after it appears: the tap that
 * opened a folder low on the screen is replayed as a click where the button
 * now sits, and closed the folder 13ms after it opened.
 */
const CLOSE_GHOST_CLICK_MS = 350;

/** Ignores the replayed tap that opened the item the Close button now covers. */
export const useCloseButton = (
  showCloseButton: boolean,
  closeActive: () => void
) => {
  const closeShownAtRef = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    if (showCloseButton) {
      closeShownAtRef.current = performance.now();
    }
  }, [showCloseButton]);
  const handleCloseClick = useCallback(() => {
    if (performance.now() - closeShownAtRef.current < CLOSE_GHOST_CLICK_MS) {
      return;
    }
    closeActive();
  }, [closeActive]);
  return handleCloseClick;
};

const CLOSE_SHOWN = { opacity: 1, y: 0 } as const;
const CLOSE_HIDDEN = { opacity: 0, y: 16 } as const;

interface CanvasCloseButtonProps {
  /** Touch screens only, once the scene's entrance has finished. */
  available: boolean;
  onClick: () => void;
  show: boolean;
}

/**
 * The phone's Close button, shown while a stack or a focused card is open:
 * the readers' round glass back button, in the same place at the foot.
 *
 * It mounts once the page is idle and then stays, hidden and inert: the
 * glass builds its WebGL context and compiles its shader when it first
 * mounts, and doing that as a folder opened cost a long frame in the middle
 * of the opening on phones.
 */
export function CanvasCloseButton({
  available,
  onClick,
  show,
}: CanvasCloseButtonProps) {
  const [idle, setIdle] = useState(false);
  // After the fade, remove the layout box so it cannot merge with reader glass.
  const [faded, setFaded] = useState(!show);
  if (show && faded) {
    setFaded(false);
  }
  const handleAnimationComplete = useCallback(() => {
    if (!show) {
      setFaded(true);
    }
  }, [show]);
  useEffect(() => {
    if (!available) {
      return;
    }
    let cancelled = false;
    whenPageIdle().then(() => {
      if (!cancelled) {
        setIdle(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [available]);
  if (!(show || (available && idle))) {
    return null;
  }
  return (
    <motion.div
      animate={show ? CLOSE_SHOWN : CLOSE_HIDDEN}
      className={tw(
        "pointer-events-none fixed inset-x-0 bottom-6 z-50 justify-center",
        faded ? "hidden" : "flex"
      )}
      inert={!show}
      initial={CLOSE_HIDDEN}
      onAnimationComplete={handleAnimationComplete}
    >
      <GlassButton
        aria-label="Close"
        className={tw("pointer-events-auto", READER_BACK_BUTTON_CLASS)}
        data-no-collapse
        material={READER_GLASS_MATERIAL}
        onClick={onClick}
        type="button"
      >
        <ArrowLeftIcon weight="bold" />
      </GlassButton>
    </motion.div>
  );
}
