// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  GLASS_HOVER_SCALE,
  GLASS_PRESS_SCALE,
  getGlassSwellPx,
} from "../src/lib/glass-tokens.ts";

const css = readFileSync(
  new URL("../src/styles/glass-tokens.css", import.meta.url),
  "utf8"
);
const token = (name: string) => {
  const match = css.match(new RegExp(`--${name}:\\s*([\\d.]+);`, "u"));
  return match ? Number(match[1]) : Number.NaN;
};

describe("glass tokens", () => {
  it("keeps the script's scales in step with the stylesheet", () => {
    expect(token("glass-hover-scale")).toBe(GLASS_HOVER_SCALE);
    expect(token("glass-press-scale")).toBe(GLASS_PRESS_SCALE);
  });

  it("swells GPU glass as the DOM control scales", () => {
    expect(getGlassSwellPx(56, 0, 0)).toBe(0);
    expect(56 + getGlassSwellPx(56, 1, 0)).toBeCloseTo(56 * GLASS_HOVER_SCALE);
    expect(56 + getGlassSwellPx(56, 1, 1)).toBeCloseTo(56 * GLASS_PRESS_SCALE);
  });
});
