import { PANEL_HEIGHT, PANEL_WIDTH } from "@/lib/map-fold";
import {
  BLOCK_LINK,
  BLOCK_LINK_ARROW,
  FONT,
  type PrintLayout,
} from "./sheet-art-layout";
import { PANELS } from "./sheet-config";

const LINE_HEIGHT = 12;

/**
 * Where the printed title block's link sits: the panel that carries it and
 * the layout's matrix moved into that panel's own px, so the anchor rides
 * the fold with the print under it.
 */
export const getSheetLinkPlacement = (layout: PrintLayout) => {
  const { x, y } = layout.titleBlock;
  const [a, b, c, d, e, f] = layout.toSheet;
  const px = x + BLOCK_LINK.x + 50;
  const py = y + BLOCK_LINK.baseline - 4;
  const sheetX = a * px + c * py + e;
  const sheetY = b * px + d * py + f;
  const column = Math.floor(sheetX / PANEL_WIDTH);
  const row = Math.floor(sheetY / PANEL_HEIGHT);
  const index = PANELS.findIndex(
    (panel) => panel.column === column && panel.row === row
  );
  return {
    index,
    transform: `matrix(${a}, ${b}, ${c}, ${d}, ${e - column * PANEL_WIDTH}, ${f - row * PANEL_HEIGHT})`,
  };
};

interface SheetLinkProps {
  layout: PrintLayout;
  transform: string;
}

/**
 * The title block's address as a real link over its printed text: the print
 * already draws the label and arrow, so the anchor's text is transparent and
 * only its underline shows, on hover. It works once the sheet is open
 * (`data-open` on the sheet) and not while it is folding shut.
 */
export const SheetLink = ({ layout, transform }: SheetLinkProps) => {
  const { x, y } = layout.titleBlock;
  return (
    <div
      className="absolute top-0 left-0 [backface-visibility:hidden]"
      style={{ transform, transformOrigin: "0 0" }}
    >
      <a
        className="no-drag invisible absolute inline-flex cursor-pointer items-center whitespace-nowrap text-transparent decoration-[#1d1c1a] decoration-[0.7px] underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-1 focus-visible:outline-[#1d1c1a] in-data-[open=true]:visible"
        href={BLOCK_LINK.url}
        rel="noopener noreferrer"
        style={{
          fontFamily: FONT,
          fontSize: BLOCK_LINK.size,
          fontWeight: 700,
          left: x + BLOCK_LINK.x,
          lineHeight: `${LINE_HEIGHT}px`,
          top: y + BLOCK_LINK.baseline - 9,
        }}
        target="_blank"
      >
        <span>{BLOCK_LINK.label}</span>
        <span
          aria-hidden="true"
          className="inline-block"
          style={{ width: BLOCK_LINK_ARROW.gap + BLOCK_LINK_ARROW.size }}
        />
      </a>
    </div>
  );
};
