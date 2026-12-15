"use no memo";

import sideProjectsInkUrl from "@/assets/paper-plane/side-projects-ink.webp";
import { getArrowheadUpperWingAffine } from "@/components/lighting/plane-renderer-affine";
import {
  DART_SHEET_LENGTH,
  DART_SHEET_WIDTH,
  type PaperPlaneVariant,
} from "@/lib/origami-plane";
import { ARROWHEAD_INK_ANCHOR } from "@/lib/origami-plane-ink";
import {
  getPaperPlaneProjection,
  type PaperPlaneFace,
  type PaperPlanePanel,
} from "./paper-plane-projection";

const PAPER_SHEET_SIZE = {
  height: DART_SHEET_LENGTH,
  width: DART_SHEET_WIDTH,
} as const;

const getInkTransform = () => {
  const [a, b, c, d, e, f] = getArrowheadUpperWingAffine();
  const { angleDeg, cx, cy, height, width } = ARROWHEAD_INK_ANCHOR;
  const angle = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tx = cx - (cos * width) / 2 + (sin * height) / 2;
  const ty = cy - (sin * width) / 2 - (cos * height) / 2;
  return `matrix(${a * cos + c * sin} ${b * cos + d * sin} ${-a * sin + c * cos} ${-b * sin + d * cos} ${a * tx + c * ty + e} ${b * tx + d * ty + f})`;
};

const INK_TRANSFORM = getInkTransform();

const pointsToString = (points: PaperPlaneFace["points"]) =>
  points.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");

const PaperFacet = ({
  face,
  gridId,
  id,
}: {
  face: PaperPlaneFace;
  gridId: string;
  id: string;
}) => (
  <>
    <clipPath clipPathUnits="userSpaceOnUse" id={id}>
      <polygon points={pointsToString(face.points)} />
    </clipPath>
    <g clipPath={`url(#${id})`}>
      <g transform={face.transform}>
        <rect
          fill="#fcfcfb"
          height={PAPER_SHEET_SIZE.height}
          width={PAPER_SHEET_SIZE.width}
        />
        <rect
          fill={`url(#${gridId})`}
          height={PAPER_SHEET_SIZE.height}
          width={PAPER_SHEET_SIZE.width}
        />
        <line
          stroke="#da7070"
          strokeOpacity="0.24"
          strokeWidth="0.75"
          x1="34"
          x2="34"
          y1="0"
          y2={PAPER_SHEET_SIZE.height}
        />
        <image
          height={ARROWHEAD_INK_ANCHOR.height}
          href={sideProjectsInkUrl}
          opacity="0.92"
          transform={INK_TRANSFORM}
          width={ARROWHEAD_INK_ANCHOR.width}
        />
        <rect
          fill="#18202c"
          height={PAPER_SHEET_SIZE.height}
          opacity={face.shade}
          width={PAPER_SHEET_SIZE.width}
        />
      </g>
    </g>
  </>
);

const PaperPanel = ({
  gridId,
  idPrefix,
  panel,
}: {
  gridId: string;
  idPrefix: string;
  panel: PaperPlanePanel;
}) => (
  <g>
    {panel.faces.map((face) => (
      <PaperFacet
        face={face}
        gridId={gridId}
        id={`${idPrefix}-clip-${face.id}`}
        key={face.id}
      />
    ))}
    <polygon
      fill="none"
      points={pointsToString(panel.outline)}
      stroke="#aeb6c1"
      strokeLinejoin="round"
      strokeOpacity="0.48"
      strokeWidth="0.52"
    />
  </g>
);

export const PaperPlaneArtworkContents = ({
  idPrefix,
  variant,
}: {
  idPrefix: string;
  variant: PaperPlaneVariant;
}) => {
  const gridId = `${idPrefix}-grid`;
  const panels = getPaperPlaneProjection(variant);

  return (
    <>
      <defs>
        <pattern
          height="8.5"
          id={gridId}
          patternUnits="userSpaceOnUse"
          width="8.5"
        >
          <path
            d="M4.25 0V8.5M0 4.25H8.5"
            fill="none"
            stroke="#5c94d4"
            strokeOpacity="0.25"
            strokeWidth="0.6"
          />
        </pattern>
      </defs>
      {panels.map((panel) => (
        <PaperPanel
          gridId={gridId}
          idPrefix={idPrefix}
          key={panel.id}
          panel={panel}
        />
      ))}
    </>
  );
};
