import { useEffect, useState } from "react";
import type { CanvasEntrancePhase } from "@/hooks/use-canvas-entrance";
import type { LightingMode } from "@/lib/lamp-config";
import { tw } from "@/lib/utils";

/** What keeps this visit from the full desk, if anything. */
type ExperienceGap = "mobile" | "simplified";

const NOTICES: Record<ExperienceGap, string> = {
  mobile: "Get the full experience on desktop",
  simplified: "You are viewing a simplified version",
};

interface ExperienceNoticeProps {
  entrance: CanvasEntrancePhase;
  hidden: boolean;
  lightingMode: LightingMode;
  lightweight: boolean;
}

/**
 * A line of text at the top of the desk, on a wash of the desk's own colour
 * that fades to nothing, so the scene runs on under it. Decided once, when
 * the entrance starts: the lamp has come on or given up by then, and a lamp
 * switched off later (the local debug switch) is a choice, not a gap.
 */
export const CanvasExperienceNotice = ({
  lightweight,
  entrance,
  hidden,
  lightingMode,
}: ExperienceNoticeProps) => {
  const [gap, setGap] = useState<ExperienceGap | null | undefined>();
  useEffect(() => {
    if (entrance !== "waiting" && gap === undefined) {
      const fallback = lightweight ? "mobile" : "simplified";
      setGap(lightingMode === "off" ? fallback : null);
    }
  }, [lightweight, entrance, gap, lightingMode]);
  if (!gap) {
    return null;
  }
  return (
    <div
      aria-hidden={hidden}
      className={tw(
        "experience-notice pointer-events-none fixed inset-x-0 top-0 z-40",
        hidden && "experience-notice-hidden"
      )}
      data-experience-gap={gap}
      role="note"
    >
      {NOTICES[gap]}
    </div>
  );
};
