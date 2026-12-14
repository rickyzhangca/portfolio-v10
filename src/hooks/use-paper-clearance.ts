import { type RefObject, useCallback, useLayoutEffect, useState } from "react";
import type { ArticleSource } from "@/types/article";

function above(element: HTMLElement, paper: HTMLElement) {
  const difference = Number(element.style.zIndex) - Number(paper.style.zIndex);
  return difference === 0
    ? paper.compareDocumentPosition(element) ===
        Node.DOCUMENT_POSITION_FOLLOWING
    : difference > 0;
}

function overlaps(paper: DOMRect, element: Element) {
  const face = element.getBoundingClientRect();
  return (
    face.width > 0 &&
    face.height > 0 &&
    face.right > paper.left &&
    face.left < paper.right &&
    face.bottom > paper.top &&
    face.top < paper.bottom
  );
}

function findBlockers(
  elements: Map<string, HTMLDivElement>,
  root: HTMLElement,
  trigger: HTMLElement,
  paper: DOMRect
) {
  const blockers: Element[] = [];
  const collect = (element: HTMLElement) => {
    for (const face of element.querySelectorAll("[data-desk-face]")) {
      if (overlaps(paper, face)) {
        blockers.push(face);
      }
    }
  };
  for (const item of elements.values()) {
    if (above(item, root)) {
      collect(item);
    }
  }
  const frame = trigger.closest<HTMLElement>("[data-repulsion-card-id]");
  if (frame) {
    for (const sibling of root.querySelectorAll<HTMLElement>(
      "[data-repulsion-card-id]"
    )) {
      if (above(sibling, frame)) {
        collect(sibling);
      }
    }
  }
  return blockers;
}

interface PendingPaper {
  blockers: Element[];
  open: () => void;
  paper: Element;
  source: ArticleSource;
}

export function usePaperClearance(
  elements: RefObject<Map<string, HTMLDivElement>>,
  readerOpen: boolean
) {
  const [pending, setPending] = useState<PendingPaper | null>(null);
  useLayoutEffect(() => {
    if (!pending) {
      return;
    }
    if (readerOpen) {
      setPending(null);
      return;
    }
    const controller = new AbortController();
    const interrupt = () => setPending(null);
    for (const event of ["keydown", "pointerdown", "wheel", "blur", "resize"]) {
      window.addEventListener(event, interrupt, {
        capture: event !== "blur",
        signal: controller.signal,
      });
    }
    // Only the reader waits. The desk is already travelling to its final
    // offsets, on the same Motion frames as the lamp's shadow measurements.
    const start = performance.now();
    let frame: number;
    const check = (now: number) => {
      const paper = pending.paper.getBoundingClientRect();
      if (
        now - start < 75 &&
        pending.blockers.some((face) => overlaps(paper, face))
      ) {
        frame = requestAnimationFrame(check);
        return;
      }
      controller.abort();
      pending.open();
    };
    frame = requestAnimationFrame(check);
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
    };
  }, [pending, readerOpen]);

  const clearPaper = useCallback(
    (
      source: ArticleSource,
      trigger: HTMLElement | undefined,
      open: () => void
    ) => {
      const root = elements.current.get(source.itemId);
      const paper = trigger?.querySelector("[data-paper-frame]");
      if (
        root &&
        trigger &&
        paper &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        const blockers = findBlockers(
          elements.current,
          root,
          trigger,
          paper.getBoundingClientRect()
        );
        if (blockers.length) {
          setPending({ blockers, open, paper, source });
          return;
        }
      }
      open();
    },
    [elements]
  );
  return { clearPaper, pendingSource: pending?.source };
}
