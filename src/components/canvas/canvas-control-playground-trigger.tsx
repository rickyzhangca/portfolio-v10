import { MagicWandIcon } from "@phosphor-icons/react";
import { useAtomValue } from "jotai";
import { useId } from "react";
import { GlassBadge } from "@/components/liquid-glass/glass-badge";
import { GlassPopoverTrigger } from "@/components/liquid-glass/glass-popover";
import { playgroundOverrideCountAtom } from "@/context/playground-settings";
import { ICON_BUTTON } from "./canvas-controls-styles";

export const PlaygroundTrigger = ({ preload }: { preload: () => void }) => {
  const count = useAtomValue(playgroundOverrideCountAtom);
  const descriptionId = useId();

  return (
    <div className="relative flex">
      <GlassPopoverTrigger
        aria-describedby={count > 0 ? descriptionId : undefined}
        aria-label="Open playground"
        className={`${ICON_BUTTON} peer`}
        onFocus={preload}
        onPointerEnter={preload}
      >
        <MagicWandIcon size={16} weight="bold" />
      </GlassPopoverTrigger>
      {/* The trigger transforms its label during the morph, so anchor the badge beside it. */}
      {count > 0 ? (
        <>
          <span
            aria-hidden="true"
            className="canvas-control pointer-events-none absolute -top-2 -right-1 z-10 peer-aria-expanded:opacity-0 peer-data-[glass-morphing]:opacity-0"
          >
            <GlassBadge
              className="text-background1! [&:not([data-glass-ready])]:bg-foreground1! relative h-auto! min-h-5 w-auto! min-w-5 justify-center px-1 py-0.5 text-[10px]! tabular-nums"
              speed={0}
              tint={0.95}
            >
              {String(count)}
            </GlassBadge>
          </span>
          <span hidden id={descriptionId}>
            {`${count} ${count === 1 ? "override" : "overrides"}`}
          </span>
        </>
      ) : null}
    </div>
  );
};
