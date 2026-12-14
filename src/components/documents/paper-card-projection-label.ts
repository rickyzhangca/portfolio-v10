import { cancelFrame, frame } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";

const LANDED_TOLERANCE_PX = 1;

export function usePaperLabelCorrection(isOpening = false) {
  const [isProjecting, setProjecting] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const isOpeningRef = useRef(isOpening);
  isOpeningRef.current = isOpening;
  const correctLabelRef = useRef<(() => void) | null>(null);
  const stopCorrectingLabel = useCallback(() => {
    setProjecting(false);
    if (correctLabelRef.current) {
      cancelFrame(correctLabelRef.current);
      correctLabelRef.current = null;
    }
    if (labelRef.current) {
      labelRef.current.style.transform = "";
    }
  }, []);
  const startCorrectingLabel = useCallback(() => {
    stopCorrectingLabel();
    setProjecting(true);
    let sawMotion = false;
    // Runs after Motion has written the paper's transform for this frame.
    // Both boxes share the canvas transform, so their ratio is the paper's own
    // layout scale, which the label undoes from the paper's top-left corner.
    // On return, release `isProjecting` as soon as the sheet visually lands
    // (<= 1px) instead of waiting for Motion's long spring rest tail.
    const correct = () => {
      const card = frameRef.current?.getBoundingClientRect();
      const paper = surfaceRef.current?.getBoundingClientRect();
      if (!(card?.width && card.height && paper?.width && paper.height)) {
        return;
      }
      if (labelRef.current) {
        labelRef.current.style.transform = `scale(${card.width / paper.width}, ${card.height / paper.height})`;
      }
      if (isOpeningRef.current) {
        return;
      }
      const deltaW = Math.abs(paper.width - card.width);
      const deltaH = Math.abs(paper.height - card.height);
      if (deltaW > LANDED_TOLERANCE_PX || deltaH > LANDED_TOLERANCE_PX) {
        sawMotion = true;
        return;
      }
      if (
        sawMotion &&
        Math.abs(paper.left - card.left) <= LANDED_TOLERANCE_PX &&
        Math.abs(paper.top - card.top) <= LANDED_TOLERANCE_PX
      ) {
        stopCorrectingLabel();
      }
    };
    correctLabelRef.current = correct;
    frame.postRender(correct, true);
  }, [stopCorrectingLabel]);
  useEffect(() => stopCorrectingLabel, [stopCorrectingLabel]);
  return {
    frameRef,
    isProjecting,
    labelRef,
    startCorrectingLabel,
    stopCorrectingLabel,
    surfaceRef,
  };
}
