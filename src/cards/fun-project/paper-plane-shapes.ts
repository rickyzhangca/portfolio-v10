export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Resting nudge (card px) applied to the whole plane. Positive x is right,
// positive y is down. Tuned so the plane sits in the open space between the
// "Make designs happen" card and the right edge of the desk.
export const PLANE_NUDGE_X = 67;
export const PLANE_NUDGE_Y = 78;
