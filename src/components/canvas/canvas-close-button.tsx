import { ArrowLeftIcon } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useLayoutEffect, useRef } from "react";
import {
  READER_BACK_BUTTON_CLASS,
  READER_GLASS_MATERIAL,
} from "@/components/documents/reader-toolbar";
import { GlassButton } from "@/components/liquid-glass/glass-button";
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

/**
 * The phone's Close button, shown while a stack or a focused card is open:
 * the readers' round glass back button, in the same place at the foot.
 */
export const renderCloseButton = (
  showCloseButton: boolean,
  onClick: () => void
) => (
  <AnimatePresence>
    {showCloseButton ? (
      <motion.div
        animate={{ opacity: 1, y: 0 }}
        className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center"
        exit={{ opacity: 0, y: 16 }}
        initial={{ opacity: 0, y: 16 }}
        key="close"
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
    ) : null}
  </AnimatePresence>
);
