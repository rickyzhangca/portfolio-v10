import {
  type LocalShadowProxy,
  MAX_RECEIVER_PROXIES,
  OUTLINE_SLICES,
  PROXY_FLOATS,
  SHAPE_CODE,
} from "./desk-proxies-types";

const MATERIAL_CODE = { glass: 1, opaque: 0, paper: -1 };

/**
 * Packs up to `MAX_RECEIVER_PROXIES` local proxies into a Float32Array uniform
 * buffer starting at `floatOffset` (all headers, then the outline table).
 * Unused slots are zero-filled so the shader exits early on `axes.w <= 0`.
 */
export const packReceiverProxies = (
  proxies: readonly LocalShadowProxy[],
  target: Float32Array,
  floatOffset: number,
  extraOffsetX = 0,
  extraOffsetY = 0
) => {
  for (let i = 0; i < MAX_RECEIVER_PROXIES; i += 1) {
    const base = floatOffset + i * PROXY_FLOATS;
    const p = proxies[i];
    if (!p) {
      target.fill(0, base, base + PROXY_FLOATS);
      continue;
    }
    target[base] = p.cx + extraOffsetX;
    target[base + 1] = p.cy + extraOffsetY;
    target[base + 2] = p.halfW;
    target[base + 3] = p.halfH;
    target[base + 4] = p.cosA;
    target[base + 5] = p.sinA;
    target[base + 6] = p.outline ? i * (OUTLINE_SLICES / 2) : p.radius;
    target[base + 7] = p.depthOpacity;
    target[base + 8] = p.bottomZ;
    target[base + 9] = p.topZ;
    target[base + 10] = p.shapeCode;
    target[base + 11] = MATERIAL_CODE[p.material];
    const detail =
      floatOffset +
      MAX_RECEIVER_PROXIES * PROXY_FLOATS +
      i * OUTLINE_SLICES * 2;
    if (p.outline) {
      target.set(p.outline.spans, detail);
    } else if (p.shapeCode === SHAPE_CODE.folder) {
      // A folder never needs outline spans. Reuse its first vector.
      target[detail] = p.bounce?.[0] ?? 0;
      target[detail + 1] = p.bounce?.[1] ?? 0;
      target[detail + 2] = p.bounce?.[2] ?? 0;
    }
  }
};
