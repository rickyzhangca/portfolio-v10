import { useAtom } from "jotai";
import { useCallback } from "react";
import {
  cursorModeAtom,
  DEFAULT_CURSOR_MODE,
  deskBackgroundAtom,
  paperPlaneVariantAtom,
} from "@/context/atoms";
import {
  DEFAULT_PAPER_PLANE_VARIANT,
  PAPER_PLANE_VARIANTS,
} from "@/lib/origami-plane";
import { tw } from "@/lib/utils";
import { CanvasControlActions } from "./canvas-control-actions";
import { RadioOption } from "./canvas-control-panel-radio";
import { FIELDSET, SECTION_LABEL } from "./canvas-control-panel-shared";

const CURSOR_OPTIONS = [
  { label: "More native", value: DEFAULT_CURSOR_MODE },
  { label: "Pointer allowed", value: "pointer-allowed" },
] as const;

const BACKGROUNDS = [
  { label: "Laminate", value: "laminate" },
  { label: "White Oak", value: "white-oak" },
] as const;

export const VariantsPanel = () => {
  const [planeVariant, setPlaneVariant] = useAtom(paperPlaneVariantAtom);
  const [cursorMode, setCursorMode] = useAtom(cursorModeAtom);
  const [background, setBackground] = useAtom(deskBackgroundAtom);
  const handleReset = useCallback(() => {
    setBackground("laminate");
    setPlaneVariant(DEFAULT_PAPER_PLANE_VARIANT);
    setCursorMode(DEFAULT_CURSOR_MODE);
  }, [setBackground, setCursorMode, setPlaneVariant]);

  return (
    <>
      <fieldset className={FIELDSET}>
        <legend className={SECTION_LABEL}>Paper airplane</legend>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 px-1">
          {PAPER_PLANE_VARIANTS.map((option) => (
            <RadioOption
              isActive={planeVariant === option.value}
              key={option.value}
              label={option.label}
              onSelect={setPlaneVariant}
              value={option.value}
            />
          ))}
        </div>
      </fieldset>
      <fieldset className={FIELDSET}>
        <legend
          className={tw(SECTION_LABEL, "text-foreground1/75 opacity-100")}
        >
          Cursor
        </legend>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 px-1 [&>div:has([role=checkbox]:focus-visible)_label]:underline">
          {CURSOR_OPTIONS.map((option) => (
            <RadioOption
              isActive={cursorMode === option.value}
              key={option.value}
              label={option.label}
              onSelect={setCursorMode}
              value={option.value}
            />
          ))}
        </div>
      </fieldset>
      <fieldset className={FIELDSET}>
        <legend
          className={tw(SECTION_LABEL, "text-foreground1/75 opacity-100")}
        >
          Background
        </legend>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 px-1 [&>div:has([role=checkbox]:focus-visible)_label]:underline">
          {BACKGROUNDS.map((option) => (
            <RadioOption
              isActive={background === option.value}
              key={option.value}
              label={option.label}
              onSelect={setBackground}
              value={option.value}
            />
          ))}
        </div>
      </fieldset>
      <CanvasControlActions
        isResetDisabled={
          background === "laminate" &&
          planeVariant === DEFAULT_PAPER_PLANE_VARIANT &&
          cursorMode === DEFAULT_CURSOR_MODE
        }
        onReset={handleReset}
        resetLabel="Reset variants"
      />
    </>
  );
};
