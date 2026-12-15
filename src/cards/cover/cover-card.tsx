import { memo, useContext } from "react";
import type { CoverCardContent } from "@/cards/registry";
import { FolderSurfaceReadyContext } from "@/components/lighting/lit-folder";
import { tw } from "@/lib/utils";
import {
  GRID_STYLE,
  getCssLogoStyle,
  getFaceFinishStyle,
  PAPER_STYLE,
} from "./cover-face";
import { getCoverLogoRect } from "./cover-layout";

interface CoverCardProps {
  content: CoverCardContent;
}

/**
 * A company folder's front: board, logo and live text as separate layers, so
 * the desk lamp lights the board and the logo's relief (FolderLighting), and
 * the text stays sharp, selectable and in step with the data.
 */
const getSubtitleColor = (
  content: CoverCardContent,
  isLit: boolean
): string => {
  if (!isLit && content.board.ink) {
    return content.board.ink;
  }
  return content.board.optics
    ? "rgba(242, 247, 248, 0.94)"
    : content.board.accent;
};

const CoverCardComponent = ({ content }: CoverCardProps) => {
  const logo = getCoverLogoRect(content.board.logoFit);
  const isLitSurfaceActive = useContext(FolderSurfaceReadyContext);
  const suppressCssSurface =
    Boolean(content.board.optics) && isLitSurfaceActive;
  return (
    <div className="relative h-full w-full overflow-hidden">
      <div
        aria-hidden="true"
        className="absolute inset-0"
        data-folder-css-surface=""
        data-snapshot-bg={content.board.background}
        style={{
          background: suppressCssSurface
            ? "transparent"
            : content.board.background,
          filter:
            content.board.optics && !suppressCssSurface
              ? "brightness(calc(1 - 0.4 * var(--night, 0))) saturate(calc(1 - 0.5 * var(--night, 0)))"
              : undefined,
        }}
      >
        {suppressCssSurface ? null : (
          <>
            {content.board.texture === "paper" ? (
              <div className="absolute inset-0" style={PAPER_STYLE} />
            ) : null}
            {content.board.pattern === "grid" ? (
              <div className="absolute inset-0" style={GRID_STYLE} />
            ) : null}
            <div
              className="absolute inset-0"
              style={getFaceFinishStyle(content.board)}
            />
          </>
        )}
      </div>
      <img
        alt={content.company}
        className={tw("absolute", suppressCssSurface && "opacity-0")}
        data-snapshot-hidden={suppressCssSurface ? "" : undefined}
        decoding="async"
        height={logo.height}
        src={content.logo}
        style={{
          left: logo.x,
          top: logo.y,
          ...(suppressCssSurface
            ? null
            : getCssLogoStyle(content.board.logoFinish)),
        }}
        width={logo.width}
      />
      {/* Transmissive covers draw their frosted plastic body at z-10; keeping
          their live text at z-20 preserves native Retina DOM sharpness above
          the shader without altering non-WebGPU layout. Offset clear of the
          ultrasonic spine hinge so silkscreened ink sits cleanly on the face.
          The ink is near-opaque white with only a hairline shadow: silkscreen
          ink lies flat, and a soft halo read as a heavy smudge. */}
      <div
        className={tw(
          "absolute right-4 bottom-6 left-[32px]",
          content.board.optics && "z-20"
        )}
      >
        <p className="text-[16px] leading-tight font-semibold tracking-[-0.01em] text-[#f7fafa] [text-shadow:0_0.5px_1px_rgba(0,0,0,0.16)]">
          {content.company}
        </p>
        {content.title ? (
          <p
            className="mt-1 text-[12.5px] leading-snug font-medium tracking-[0.005em] [text-shadow:0_0.5px_1px_rgba(0,0,0,0.14)]"
            style={{
              color: getSubtitleColor(content, suppressCssSurface),
            }}
          >
            {content.title}
          </p>
        ) : null}
      </div>
    </div>
  );
};

export const CoverCard = memo(CoverCardComponent);
