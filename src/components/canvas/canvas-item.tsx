import { type CSSProperties, memo } from "react";
import { getEntranceOrigin } from "@/lib/canvas-entrance";
import {
  CanvasItemContent,
  type CanvasItemRendererProps,
} from "./canvas-item-content";

const CanvasItemRendererComponent = (props: CanvasItemRendererProps) => {
  const { entranceDelay = 0, item, itemIndex, readerBackground } = props;
  const origin = getEntranceOrigin(item);
  return (
    // The entrance moves this wrapper, never the item, so it composes with
    // the item's own drag, repulsion and focus transforms.
    <div
      className="canvas-entrance-item"
      data-canvas-item-id={item.id}
      data-reader-background={readerBackground ? "" : undefined}
      style={
        {
          "--entrance-delay": `${entranceDelay}ms`,
          // Neighbours lean opposite ways, like cards dealt by hand.
          "--entrance-tilt": itemIndex % 2 === 0 ? "-1.5deg" : "1.5deg",
          transformOrigin: `${origin.x}px ${origin.y}px`,
          zIndex: item.zIndex,
        } as CSSProperties
      }
    >
      <CanvasItemContent {...props} />
    </div>
  );
};

export const CanvasItemRenderer = memo(CanvasItemRendererComponent);
