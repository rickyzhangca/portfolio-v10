/**
 * Shared glass tokens for script: what `src/styles/glass-tokens.css` sets as
 * custom properties, for glass drawn on the GPU that must follow its DOM
 * control (Moss World's Close lens) and for the size its primary controls share.
 * `tools/glass-tokens.test.ts` keeps the scales in step with the stylesheet.
 */

/** Hover grows a glass control by this much (`--glass-hover-scale`). */
export const GLASS_HOVER_SCALE = 1.05;
/** A press gives to this (`--glass-press-scale`). */
export const GLASS_PRESS_SCALE = 0.95;

/** A primary control (reader, Moss World, time machine): a 56px circle or pill. */
export const GLASS_ACTION_PX = 56;

/**
 * How many px a glass of `size` px grows (or, below zero, gives) at a hover
 * and a press progress, each 0..1, so GPU glass matches the DOM control's
 * `scale`. A press is always under a hover: both at 1 give the press scale.
 */
export const getGlassSwellPx = (size: number, hover: number, press: number) =>
  size *
  ((GLASS_HOVER_SCALE - 1) * hover -
    (GLASS_HOVER_SCALE - GLASS_PRESS_SCALE) * press);
