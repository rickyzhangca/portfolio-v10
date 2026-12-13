import { type RefObject, useContext, useLayoutEffect, useState } from "react";
import { isLampVisible } from "@/components/lighting/lamp-shadows";
import { CanvasEntranceSettledContext } from "@/context/canvas-layout";

// A near miss should warm on the settled desk, not compete with its first view.
export function useBagStartup(
  rootRef: RefObject<HTMLElement | null>,
  intent: boolean,
  paused: boolean
) {
  const settled = useContext(CanvasEntranceSettledContext);
  const [start, setStart] = useState<"visible" | "deferred" | null>(null);
  useLayoutEffect(() => {
    const element = rootRef.current;
    if (!element || start || paused) {
      return;
    }
    if (isLampVisible(element.getBoundingClientRect(), 0)) {
      setStart("visible");
      return;
    }
    if (intent || typeof IntersectionObserver === "undefined") {
      setStart("deferred");
      return;
    }
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (active && entries.some((entry) => entry.isIntersecting)) {
          setStart("deferred");
        }
      },
      {
        root: element.closest(".react-transform-wrapper"),
        rootMargin: settled ? "240px" : "0px",
      }
    );
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [intent, paused, rootRef, settled, start]);
  return start;
}
