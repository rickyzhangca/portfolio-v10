import { animate, cancelFrame, frame } from "framer-motion";
import { type RefObject, useLayoutEffect, useRef } from "react";
import { SPRING_PRESETS } from "@/lib/animation";
import {
  BACKDROP_SPREAD_CLOSE,
  BACKDROP_SPREAD_OPEN,
  RETURN_FADE,
  RETURN_FADE_MIN_SCROLL,
} from "./reader-shell-types";

export function useReaderPresence(
  isPresent: boolean,
  viewportRef: RefObject<HTMLDivElement | null>
) {
  const wasPresentRef = useRef(isPresent);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs passed in are stable objects, read only inside the callback
  useLayoutEffect(() => {
    // A canceled exit reuses the open dialog, so Base UI's initialFocus won't rerun.
    if (isPresent && !wasPresentRef.current) {
      viewportRef.current?.focus({ preventScroll: true });
    }
    wasPresentRef.current = isPresent;
  }, [isPresent]);
}

export function useReaderBackdropSpread({
  backdrop,
  contentLayoutId,
  isPresent,
  reducedMotion,
  viewportRef,
}: {
  backdrop: HTMLDivElement | null;
  contentLayoutId: string | undefined;
  isPresent: boolean;
  reducedMotion: boolean | null;
  viewportRef: RefObject<HTMLDivElement | null>;
}) {
  const spreadRef = useRef(reducedMotion ? 1 : 0);
  // Expand the white sheet smoothly out from the flying paper card to the
  // full viewport on open, and pull it back in from all four screen edges
  // into the shrinking paper on close so the whole screen reads as one sheet.
  // The backdrop arrives as state: Base UI's portal mounts it after the
  // dialog's first layout effect, so a ref read there found nothing and the
  // sheet faded in full screen instead of spreading from the paper.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs passed in are stable objects, read only inside the callback
  useLayoutEffect(() => {
    if (!(backdrop && contentLayoutId)) {
      return;
    }
    if (reducedMotion) {
      spreadRef.current = isPresent ? 1 : 0;
      backdrop.style.clipPath = "";
      return;
    }
    const writeClip = () => {
      const surface = viewportRef.current?.querySelector<HTMLElement>(
        "[data-paper-surface]"
      );
      const spread = Math.max(0, Math.min(1, spreadRef.current));
      if (!surface || spread >= 0.998) {
        backdrop.style.clipPath = "";
        return;
      }
      const rect = surface.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) {
        return;
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const stay = 1 - spread;
      const top = Math.max(0, rect.top * stay);
      const right = Math.max(0, (vw - rect.right) * stay);
      const bottom = Math.max(0, (vh - rect.bottom) * stay);
      const left = Math.max(0, rect.left * stay);
      // Keep the paper's own corners so the sheet never shows as a
      // differently shaped layer around it.
      const radius = 3 * stay;
      backdrop.style.clipPath = `inset(${top.toFixed(1)}px ${right.toFixed(1)}px ${bottom.toFixed(1)}px ${left.toFixed(1)}px round ${radius.toFixed(1)}px)`;
    };
    const syncFrame = () => {
      writeClip();
    };
    frame.postRender(syncFrame, true);
    const controls = animate(
      spreadRef.current,
      isPresent ? 1 : 0,
      isPresent
        ? {
            ...BACKDROP_SPREAD_OPEN,
            onComplete: () => {
              spreadRef.current = 1;
              cancelFrame(syncFrame);
              backdrop.style.clipPath = "";
            },
            onUpdate: (value) => {
              spreadRef.current = value;
            },
          }
        : {
            ...BACKDROP_SPREAD_CLOSE,
            onComplete: () => {
              spreadRef.current = 0;
            },
            onUpdate: (value) => {
              spreadRef.current = value;
            },
          }
    );
    return () => {
      controls.stop();
      cancelFrame(syncFrame);
    };
  }, [backdrop, contentLayoutId, isPresent, reducedMotion]);
}

export function useReaderReturnSlide(
  isPresent: boolean,
  documentRef: RefObject<HTMLDivElement | null>,
  returnScrollRef: RefObject<number>,
  viewportRef?: RefObject<HTMLDivElement | null>
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs passed in are stable objects, read only inside the callback
  useLayoutEffect(() => {
    const documentElement = documentRef.current;
    if (!documentElement || isPresent) {
      return;
    }
    let offset = returnScrollRef.current;
    if (
      offset <= 0 &&
      viewportRef?.current &&
      viewportRef.current.scrollTop > 0
    ) {
      offset = viewportRef.current.scrollTop;
      viewportRef.current.scrollTop = 0;
    }
    if (offset <= 0) {
      return;
    }
    // The viewport is already at the top for the projection measurement.
    // Slide the page down from the scrolled position on the same spring.
    documentElement.style.transform = `translateY(${-offset}px)`;
    const controls = animate(offset, 0, {
      ...SPRING_PRESETS.smooth,
      onUpdate: (value) => {
        documentElement.style.transform =
          value <= 0.5 ? "" : `translateY(${-value}px)`;
      },
    });
    // The card shows the top of the page, so text still sliding down would
    // cross it as a second copy. Clear it before the paper starts to fade.
    const fade =
      offset > RETURN_FADE_MIN_SCROLL
        ? animate(1, 0, {
            ...RETURN_FADE,
            onUpdate: (value) => {
              documentElement.style.opacity = String(value);
            },
          })
        : null;
    return () => {
      controls.stop();
      fade?.stop();
      documentElement.style.transform = "";
      documentElement.style.opacity = "";
    };
  }, [isPresent]);
}
