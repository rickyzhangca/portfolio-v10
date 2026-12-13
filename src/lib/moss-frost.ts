interface Size {
  height: number;
  width: number;
}

interface Lens extends Size {
  refractStrength?: number;
  x: number;
  y: number;
}

export interface MossFrostBounds {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

// Walk a consumer's half-open bounds back through its normalized UVs. Keep
// one source texel beyond each outermost tap for linear filtering and rounding.
const sourceBounds = (
  box: MossFrostBounds,
  output: Size,
  source: Size,
  tapX: number,
  tapY: number
): MossFrostBounds => {
  const sx = source.width / output.width;
  const sy = source.height / output.height;
  return {
    x0: Math.max(0, Math.floor(box.x0 * sx - tapX - 1)),
    x1: Math.min(source.width, Math.ceil(box.x1 * sx + tapX + 1)),
    y0: Math.max(0, Math.floor(box.y0 * sy - tapY - 1)),
    y1: Math.min(source.height, Math.ceil(box.y1 * sy + tapY + 1)),
  };
};

// applyGlassLens samples up to d = 1.2 CSS px. The normalized meniscus
// pull can reach full strength, plus the frost's share of RGB dispersion.
const RIM = 1.2;
const PULL = 1 + 0.14 * 0.35;
const GAUSSIAN_TAP = 7.395_38;

export const createMossFrostScissors =
  (scene: Size, half: Size, quarter: Size) =>
  (dpr: number, lenses: readonly (Lens | null)[] = []) => {
    const width = scene.width / dpr;
    const height = scene.height / dpr;
    let x0 = width;
    let y0 = height;
    let x1 = 0;
    let y1 = 0;
    for (const [index, lens] of lenses.entries()) {
      if (!lens || lens.width <= 1 || lens.height <= 1) {
        continue;
      }
      const left = lens.x - RIM;
      const top = lens.y - RIM;
      const right = lens.x + lens.width + RIM;
      const bottom = lens.y + lens.height + RIM;
      if (right <= 0 || bottom <= 0 || left >= width || top >= height) {
        continue;
      }
      const strength = lens.refractStrength ?? (index === 0 ? 30 : 18);
      const pull = Math.abs(strength) * PULL;
      x0 = Math.min(x0, left - pull);
      x1 = Math.max(x1, right + pull);
      y0 = Math.min(y0, top - pull);
      y1 = Math.max(y1, bottom + pull);
    }
    if (x0 >= x1 || y0 >= y1) {
      return null;
    }

    // The composite also clamps UVs to [0.001, 0.999] near the viewport edge.
    const vertical = sourceBounds(
      { x0, x1, y0, y1 },
      { height, width },
      quarter,
      quarter.width * 0.001,
      quarter.height * 0.001
    );
    const horizontal = sourceBounds(
      vertical,
      quarter,
      quarter,
      0,
      GAUSSIAN_TAP
    );
    const down2 = sourceBounds(horizontal, quarter, quarter, GAUSSIAN_TAP, 0);
    const down1 = sourceBounds(down2, quarter, half, 0.5, 0.5);
    return { down1, down2, horizontal, vertical };
  };
