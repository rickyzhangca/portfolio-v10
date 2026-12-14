import { useEffect, useState } from "react";
import { isDeskLampSupported } from "@/components/lighting/desk-lamp-support";
import type { CanvasEntrancePhase } from "@/hooks/use-canvas-entrance";
import type { LightingMode } from "@/lib/lamp-config";
import { tw } from "@/lib/utils";

/** What keeps this visit from the full desk, if anything. */
export type ExperienceGap = "phone" | "browser" | "gpu";

const NOTICES: Record<ExperienceGap, string> = {
  browser: "Get the full experience in Chrome or Safari",
  gpu: "Get the full experience with hardware acceleration on",
  phone: "Get the full experience on desktop",
};

/**
 * Phones get the compact desk; desktops whose lamp stayed off either run a
 * browser the lamp skips, or one whose WebGPU found no adapter (or stalled).
 */
export const getExperienceGap = (
  compact: boolean,
  lightingMode: LightingMode
): ExperienceGap | null => {
  if (compact) {
    return "phone";
  }
  if (lightingMode !== "off") {
    return null;
  }
  return isDeskLampSupported() ? "gpu" : "browser";
};

interface ExperienceNoticeProps {
  compact: boolean;
  entrance: CanvasEntrancePhase;
  hidden: boolean;
  lightingMode: LightingMode;
}

/**
 * A line of text at the top of the desk, on a wash of the desk's own colour
 * that fades to nothing, so the scene runs on under it. Decided once, when
 * the entrance starts: the lamp has come on or given up by then, and a lamp
 * switched off later (the local debug switch) is a choice, not a gap.
 */
export const CanvasExperienceNotice = ({
  compact,
  entrance,
  hidden,
  lightingMode,
}: ExperienceNoticeProps) => {
  const [gap, setGap] = useState<ExperienceGap | null | undefined>();
  useEffect(() => {
    if (entrance !== "waiting" && gap === undefined) {
      setGap(getExperienceGap(compact, lightingMode));
    }
  }, [compact, entrance, gap, lightingMode]);
  if (!gap) {
    return null;
  }
  return (
    <div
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
