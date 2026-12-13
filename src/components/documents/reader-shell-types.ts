import type { Transition } from "framer-motion";
import type { ReactNode } from "react";

/**
 * Closing from further down than this, the reader text fades out while the
 * page slides back, done before the paper crossfades with the card (about a
 * tenth of a second in). A nudge this small slides home in time.
 */
export const RETURN_FADE_MIN_SCROLL = 16;
export const RETURN_FADE = { duration: 0.1, ease: "easeOut" } as const;

/**
 * The white sheet behind a projected reader is one solid sheet with the
 * paper. It fades in while it still lies exactly on the paper (the reader's
 * text is in by ~0.12s), then grows to the screen edges; closing shrinks it
 * back onto the paper first and fades it there, while the reader's text is
 * still fully drawn. A translucent sheet larger than the paper read as a
 * second layer around it.
 */
export const BACKDROP_SPREAD_OPEN = {
  type: "spring",
  stiffness: 260,
  damping: 32,
  mass: 1,
  delay: 0.12,
} as const;
/** A fixed curve, so the sheet is exactly on the paper when it starts to fade. */
export const BACKDROP_SPREAD_CLOSE = {
  duration: 0.11,
  ease: [0.4, 0, 0.2, 1],
} as const;
/** Trails the paper's own fade, so the sheet never hides the card below first. */
export const BACKDROP_FADE_IN = {
  duration: 0.15,
  ease: [0.5, 0, 0.75, 0],
} as const;
export const BACKDROP_FADE_OUT = {
  delay: 0.165,
  duration: 0.07,
  ease: "linear",
} as const;

export interface ReaderShellProps {
  actions?: ReactNode;
  backdropExitDelay?: number;
  backdropTransition?: Transition;
  children: ReactNode;
  className?: string;
  clipDuringLayout?: boolean;
  contentLayoutId?: string;
  isOpen: boolean;
  layoutId?: string;
  onClose: (method?: "button" | "keyboard" | "outside_click") => void;
  onExitComplete?: () => void;
  paperAspectRatio?: number;
  /** Escape returns focus without Base UI forcing a visible focus ring. */
  suppressEscapeFocusRing?: boolean;
  title: string;
}
