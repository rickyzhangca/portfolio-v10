import type { DeskProxy } from "./desk-proxies-types";

export const LIQUID_SIZE = 320;
export const POUR_MS = 1080;
export const WAVE = {
  width: 24,
  height: 25,
  progress: 26,
  direction: 27,
} as const;

// Start just inside the exposed desk and coast outward without a second acceleration.
export const pourProgress = (t: number) =>
  0.018 + t * (1.52 - t * (0.35 + 0.16 * t));

type Obstacle = Pick<
  DeskProxy,
  "cosA" | "sinA" | "cx" | "cy" | "halfW" | "halfH" | "radius"
>;

// Fast sweeping solves |grad arrival| = cost. Slow travel under a card
// lets both sides meet behind it without leaving unreachable pockets.
export const liquidArrival = (
  width: number,
  height: number,
  obstacles: readonly Obstacle[]
) => {
  const cell = Math.max(5, Math.max(width, height) / LIQUID_SIZE);
  const w = Math.min(LIQUID_SIZE, Math.ceil(width / cell));
  const h = Math.min(LIQUID_SIZE, Math.ceil(height / cell));
  const stride = w + 2;
  const time = new Float32Array(stride * (h + 2)).fill(1e6);
  const cost = new Float32Array(time.length);
  const wall = new Float32Array(time.length).fill(6);
  const sourceCover = new Uint8Array(time.length);
  const index = (x: number, y: number) => (y + 1) * stride + x + 1;
  for (const box of obstacles) {
    const { cx, cy, halfW, halfH, cosA, sinA, radius } = box;
    const distanceToBox = (dx: number, dy: number) => {
      const a = Math.abs(dx * cosA + dy * sinA) - halfW + radius;
      const b = Math.abs(dy * cosA - dx * sinA) - halfH + radius;
      return (
        Math.sqrt(Math.max(a, 0) ** 2 + Math.max(b, 0) ** 2) +
        Math.min(Math.max(a, b), 0) -
        radius
      );
    };
    const coversCentre = distanceToBox(width / 2 - cx, height / 2 - cy) <= 0;
    const span = Math.hypot(halfW, halfH) + 6 * cell;
    const left = Math.max(0, Math.floor((cx - span) / cell));
    const top = Math.max(0, Math.floor((cy - span) / cell));
    const right = Math.min(w, Math.ceil((cx + span) / cell));
    const bottom = Math.min(h, Math.ceil((cy + span) / cell));
    for (let y = top; y < bottom; y += 1) {
      for (let x = left; x < right; x += 1) {
        const dx = (x + 0.5) * cell - cx;
        const dy = (y + 0.5) * cell - cy;
        const distance = distanceToBox(dx, dy);
        const i = index(x, y);
        wall[i] = Math.min(wall[i], distance / cell);
        if (coversCentre && distance < 0) {
          sourceCover[i] = 1;
        }
      }
    }
  }
  // Seed the centre symmetrically, even when it falls between four cells.
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = index(x, y);
      if (wall[i] < 0) {
        // Spread radially beneath the source cover, not out of one corner.
        cost[i] = sourceCover[i] ? 1 : 9;
      } else {
        const u = (x * cell) / 64 + Math.sin((y * cell) / 78);
        const v = (y * cell) / 53 + Math.sin((x * cell) / 94);
        const drift = 1 + 0.14 * Math.sin(u) * Math.cos(v);
        cost[i] = drift * (1 + 0.55 * Math.max(0, 1 - wall[i] / 2));
      }
      if (
        Math.abs(x + 0.5 - w / 2) <= 0.5 &&
        Math.abs(y + 0.5 - h / 2) <= 0.5
      ) {
        time[i] = 0;
      }
    }
  }
  for (let sweep = 0; sweep < 8; sweep += 1) {
    const sx = sweep % 2 ? -1 : 1;
    const sy = sweep % 4 < 2 ? -1 : 1;
    for (let y = sy > 0 ? 0 : h - 1; y >= 0 && y < h; y += sy) {
      for (let x = sx > 0 ? 0 : w - 1; x >= 0 && x < w; x += sx) {
        const i = index(x, y);
        const a = Math.min(time[i - 1], time[i + 1]);
        const b = Math.min(time[i - stride], time[i + stride]);
        if (Math.min(a, b) >= time[i]) {
          continue;
        }
        const d = Math.abs(a - b);
        const c = cost[i];
        const next =
          d >= c
            ? Math.min(a, b) + c
            : (a + b + Math.sqrt(2 * c * c - d * d)) / 2;
        time[i] = Math.min(time[i], next);
      }
    }
  }
  let first = Number.POSITIVE_INFINITY;
  let last = 0;
  let lastAnywhere = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = index(x, y);
      lastAnywhere = Math.max(lastAnywhere, time[i]);
      if (wall[i] >= 0) {
        first = Math.min(first, time[i]);
        last = Math.max(last, time[i]);
      }
    }
  }
  // A folder over the source can hide the first part of the pour.
  const start = Number.isFinite(first) ? first : 0;
  const duration = last - start || lastAnywhere || 1;
  const pixels = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = index(x, y);
      const value = Math.round(
        Math.min(Math.max(time[i] - start, 0) / duration, 1) * 65_535
      );
      const offset = (y * w + x) * 4;
      pixels[offset] = Math.floor(value / 256);
      pixels[offset + 1] = value % 256;
      pixels[offset + 2] = Math.round(128 + 21 * Math.max(-6, wall[i]));
      pixels[offset + 3] = wall[i] >= 0 ? 255 : 0;
    }
  }
  return { pixels, width: w, height: h };
};
