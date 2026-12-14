import streetmapCover from "@/assets/streetmap/cover.webp";
import streetmapCover2x from "@/assets/streetmap/cover-2x.webp";
import { shuffledSwags } from "@/assets/swag/swag";
import timecarImage from "@/assets/timecar/delorean.webp";
import timecarImage2x from "@/assets/timecar/delorean-2x.webp";
import timecarSurface from "@/assets/timecar/delorean-material.webp";
import timecarNormal from "@/assets/timecar/delorean-normal.webp";
import timecarPrt from "@/assets/timecar/delorean-prt.avif";
import type {
  CanvasFunStackItem,
  CanvasSingleItem,
  CanvasSwagStackItem,
} from "@/types/canvas";

export const funProjectsItem: CanvasFunStackItem = {
  id: "fun-projects-stack",
  kind: "funstack",
  position: { x: 646, y: 522 },
  zIndex: 6,
  card: {
    id: "fun-projects-card",
    kind: "funproject",
    size: { width: 416, height: 232 },
    content: {},
  },
};

export const swagItem: CanvasSwagStackItem = {
  id: "swag-stack",
  kind: "swagstack",
  position: { x: 1061, y: 836 },
  zIndex: 7,
  cover: {
    id: "swag-cover",
    kind: "swagcover",
    size: { width: 180, height: 240 },
    content: {
      content: "My swag collection",
    },
  },
  swags: shuffledSwags,
};

/** Tiny Toronto, folded: it opens over the harbour, downtown and the Islands. */
export const streetmapItem: CanvasSingleItem = {
  id: "streetmap-item",
  kind: "single",
  position: { x: 1341, y: 803 },
  zIndex: 2,
  card: {
    id: "streetmap-card",
    kind: "streetmap",
    size: { width: 120, height: 272 },
    content: {
      compactView: { scale: 0.025, x: 1_045_234, y: 1_137_254 },
      cover: streetmapCover,
      cover2x: streetmapCover2x,
      tileBase: "https://tiles.rickyzhang.me/",
      // Downtown over a strip of harbour: the shore sits low in the frame.
      // World px of the true-north map (index frame "north", 0.073 m/px).
      view: { scale: 0.021_25, x: 1_042_269, y: 1_130_367 },
    },
  },
};

/**
 * A toy time machine parked below the swag, left of the map, with the desk
 * clear to its left: it drives off that way. It opens the earlier
 * portfolios. Desktop only, as the time machine is.
 */
export const timecarItem: CanvasSingleItem = {
  id: "timecar-item",
  kind: "single",
  position: { x: 1012, y: 1124 },
  zIndex: 3,
  card: {
    id: "timecar-card",
    kind: "timecar",
    size: { width: 248, height: 117 },
    content: {
      image: timecarImage,
      image2x: timecarImage2x,
      normalMap: timecarNormal,
      prtMap: timecarPrt,
      surfaceMap: timecarSurface,
    },
  },
};
