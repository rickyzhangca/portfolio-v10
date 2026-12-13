import {
  PLANE_EYE_OFFSET_Y,
  PLANE_PERSPECTIVE,
} from "@/components/lighting/lit-plane-support";
import {
  type PaperPlaneVariant,
  PLANE_HEIGHT,
  PLANE_WIDTH,
} from "@/lib/origami-plane";
import { REST_LOCAL_POSE, sampleHoverChargePose } from "@/lib/plane-flight";
import {
  convexHull,
  getLitPlaneOutline,
  type OutlinePoint,
  padOutline,
} from "@/lib/plane-outline";
import { FALLBACK_SHAPES } from "./paper-plane-shapes";

// Slack around the paper so the edge is easy to catch without reaching into
// the empty corners of the plane's 416 × 232 box.
const REST_PAD_PX = 6;
const HOVER_PAD_PX = 10;
// Matches the levitated DOM pose (`getDomBodyAnimate`): the paper scales up
// about the box centre and lifts up and to the right while hovered.
const ELEVATED_SCALE = 1.07;
const ELEVATED_X = 10;
const ELEVATED_Y = -26;
const HOVER_SAMPLES_S = Array.from({ length: 25 }, (_, i) => i * 0.25);
const LIT_CAMERA = { eyeOffsetY: PLANE_EYE_OFFSET_Y, eyeZ: PLANE_PERSPECTIVE };

const parsePoints = (points: string): OutlinePoint[] =>
  points.split(" ").map((pair) => {
    const [x, y] = pair.split(",").map(Number);
    return [x ?? 0, y ?? 0] as const;
  });

const elevate = ([x, y]: OutlinePoint): OutlinePoint => [
  PLANE_WIDTH / 2 + (x - PLANE_WIDTH / 2) * ELEVATED_SCALE + ELEVATED_X,
  PLANE_HEIGHT / 2 + (y - PLANE_HEIGHT / 2) * ELEVATED_SCALE + ELEVATED_Y,
];

/**
 * How far the hit element reaches past the plane's box on every side. The
 * paper can draw outside the box (the rolled dart's tail, the lifted nose),
 * and an element only paints and takes the pointer inside its own box, so a
 * clip-path vertex beyond it would be cut off.
 */
export const PLANE_HIT_OVERHANG_PX = 48;

const toClipPath = (points: OutlinePoint[]) =>
  `polygon(${points
    .map(
      ([x, y]) =>
        `${(x + PLANE_HIT_OVERHANG_PX).toFixed(1)}px ${(y + PLANE_HIT_OVERHANG_PX).toFixed(1)}px`
    )
    .join(", ")})`;

// The DOM fallback draws the flat plan-view silhouette; the lit plane draws
// the folded 3D model, which rests rolled onto one wing and rights itself as
// it lifts, so its outline differs (most for the long basic dart).
const getOutlines = (variant: PaperPlaneVariant, isLit: boolean) => {
  if (isLit) {
    // Every pose the hover charge passes through (it settles into a bob).
    const hover = HOVER_SAMPLES_S.flatMap((t) =>
      getLitPlaneOutline(variant, sampleHoverChargePose(t), LIT_CAMERA)
    );
    return {
      hover,
      rest: getLitPlaneOutline(variant, REST_LOCAL_POSE, LIT_CAMERA),
    };
  }
  const silhouette = parsePoints(FALLBACK_SHAPES[variant].silhouette);
  return { hover: silhouette.map(elevate), rest: silhouette };
};

const cache = new Map<string, string>();

/**
 * Pointer hit area for the paper plane, for an element overhanging its local
 * 416 × 232 box by `PLANE_HIT_OVERHANG_PX` on every side: the paper
 * as drawn at rest, and while hovered the hull of the resting and levitated
 * paper so following the rising nose never drops the hover.
 */
export const getPlaneHitClipPath = (
  variant: PaperPlaneVariant,
  hovered: boolean,
  isLit = false
): string => {
  const key = `${variant}:${hovered}:${isLit}`;
  const cached = cache.get(key);
  if (cached) {
    return cached;
  }
  const { hover, rest } = getOutlines(variant, isLit);
  const clipPath = toClipPath(
    hovered
      ? padOutline(convexHull([...rest, ...hover]), HOVER_PAD_PX)
      : padOutline(convexHull(rest), REST_PAD_PX)
  );
  cache.set(key, clipPath);
  return clipPath;
};
