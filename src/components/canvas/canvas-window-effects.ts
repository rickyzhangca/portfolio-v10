"use no memo";

import { type RefObject, useEffect, useLayoutEffect } from "react";
import { pauseLamp, wakeLamp } from "@/components/lighting/desk-lamp";
import { watchLampScene } from "@/components/lighting/lamp-scene";
import type { CanvasSession } from "@/context/canvas-session";

/** A long press would open the browser's image and text menu over the canvas. */
const suppressTouchContextMenu = (event: Event) => {
  if (!(event.target instanceof Element && event.target.closest("a[href]"))) {
    event.preventDefault();
  }
};

interface CanvasWindowEffectsOptions {
  bringItemToFront: (id: string) => void;
  containerRef: RefObject<HTMLDivElement | null>;
  isCoarsePointer: boolean;
  isLampOn: boolean;
  readerItemId: string | null;
  session: Pick<CanvasSession, "canvasVisible" | "mossWorldOpen">;
}

/** Lamp watching and pausing, touch menus and overscroll for the canvas. */
export const useCanvasWindowEffects = ({
  bringItemToFront,
  containerRef,
  isCoarsePointer,
  isLampOn,
  readerItemId,
  session: { canvasVisible, mossWorldOpen },
}: CanvasWindowEffectsOptions) => {
  useEffect(() => {
    const root = containerRef.current;
    if (root && isLampOn) {
      return watchLampScene(root);
    }
  }, [containerRef, isLampOn]);
  useLayoutEffect(() => {
    if (!canvasVisible) {
      pauseLamp(true, "canvas");
      return () => pauseLamp(false, "canvas");
    }
    if (!readerItemId) {
      pauseLamp(false, "canvas");
      wakeLamp();
      return () => pauseLamp(false, "canvas");
    }
    // Keep the lamp running while cards repel outward and the reader backdrop
    // fades in, then pause once the opaque white sheet covers the desk. The
    // background items are hidden then too (`data-desk-covered`), so
    // phones stop compositing a desk no one can see while the reader scrolls;
    // they come back in the commit that starts closing the reader.
    wakeLamp();
    const container = containerRef.current;
    // Raise once the opaque backdrop covers the card so quick closes also land on top.
    const raiseTimer = window.setTimeout(() => {
      bringItemToFront(readerItemId);
    }, 220);
    const timer = window.setTimeout(() => {
      pauseLamp(true, "canvas");
      container?.setAttribute("data-desk-covered", "");
    }, 450);
    return () => {
      window.clearTimeout(raiseTimer);
      window.clearTimeout(timer);
      pauseLamp(false, "canvas");
      container?.removeAttribute("data-desk-covered");
    };
  }, [bringItemToFront, canvasVisible, containerRef, readerItemId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!(container && isCoarsePointer)) {
      return;
    }
    container.addEventListener("contextmenu", suppressTouchContextMenu);
    return () =>
      container.removeEventListener("contextmenu", suppressTouchContextMenu);
  }, [containerRef, isCoarsePointer]);

  // Moss is also full-screen. Toggling <html style> at either end of a
  // flight makes the glass engine take fresh pictures as on a theme change.
  const lockOverscroll = canvasVisible || mossWorldOpen;
  useEffect(() => {
    if (!lockOverscroll) {
      return;
    }
    // Pulling the page down must not refresh or bounce while the canvas pans.
    const root = document.documentElement;
    const previous = root.style.overscrollBehavior;
    root.style.overscrollBehavior = "none";
    return () => {
      root.style.overscrollBehavior = previous;
    };
  }, [lockOverscroll]);
};
