import type { CSSProperties } from "react";
import type { CoverBoard, CoverLogoFinish } from "@/cards/registry";

// A faint printed grid that fades out down the board.
export const GRID_STYLE: CSSProperties = {
  backgroundImage:
    "linear-gradient(rgb(255 255 255 / 0.08) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.08) 1px, transparent 1px)",
  backgroundSize: "13px 13px",
  maskImage: "linear-gradient(180deg, black 0%, black 35%, transparent 85%)",
  WebkitMaskImage:
    "linear-gradient(180deg, black 0%, black 35%, transparent 85%)",
};

const PAPER_GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75 0.55' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E")`;

export const PAPER_STYLE: CSSProperties = {
  backgroundImage: PAPER_GRAIN,
  backgroundSize: "180px 180px",
  mixBlendMode: "soft-light",
  opacity: 0.55,
};

/**
 * The folder's build on the CSS board, where the lamp draws none of it: the
 * spine's weld lines as the lit board shows them, a sheen across the top and
 * a lit edge, so a flat gradient reads as a sheet of plastic.
 */
export const getFaceFinishStyle = (board: CoverBoard): CSSProperties => ({
  backgroundImage: [
    "linear-gradient(180deg, rgb(255 255 255 / 0.07) 0%, transparent 28%)",
    "linear-gradient(90deg, rgb(0 0 0 / 0.16) 0px, rgb(0 0 0 / 0.16) 9px, rgb(255 255 255 / 0.09) 9px, rgb(255 255 255 / 0.09) 10px, transparent 10px, transparent 20px, rgb(0 0 0 / 0.14) 20px, rgb(0 0 0 / 0.14) 21px, rgb(255 255 255 / 0.06) 21px, rgb(255 255 255 / 0.06) 22px, transparent 22px)",
  ].join(", "),
  boxShadow: [
    "inset 0 1px 0 rgb(255 255 255 / 0.14)",
    `inset 0 0 0 1px ${board.rim ?? "rgb(255 255 255 / 0.06)"}`,
    board.rim ? `inset 0 0 14px -4px ${board.rim}` : null,
    "inset 0 -1px 0 rgb(0 0 0 / 0.2)",
  ]
    .filter(Boolean)
    .join(", "),
});

/** How each process sits on the CSS board: a deboss is no paper-white disc. */
export const getCssLogoStyle = (finish: CoverLogoFinish): CSSProperties =>
  finish === "deboss"
    ? { filter: "drop-shadow(0 1px 0 rgb(255 255 255 / 0.08))", opacity: 0.78 }
    : { filter: "drop-shadow(0 1px 1.5px rgb(0 0 0 / 0.3))" };
