import type { Transition } from "framer-motion";
import type { CanvasFunStackItem, Position } from "@/types/canvas";

export interface FunProjectGroupProps {
  dragDisabled: boolean;
  item: CanvasFunStackItem;
  onBringToFront: () => void;
  onCardHeightMeasured?: (cardId: string, height: number) => void;
  onDragEnd?: () => void;
  onDragStart?: () => void;
  onPositionUpdate: (position: Position) => void;
  repulsionOffset: Position;
  repulsionTransition?: Transition;
  scale: number;
  setRootRef?: (el: HTMLDivElement | null) => void;
}
