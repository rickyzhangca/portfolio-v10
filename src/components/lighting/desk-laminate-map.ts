import laminateUrl from "@/assets/desk/desk-laminate.webp?no-inline";
import { loadLampBitmap } from "./lamp-bitmap";

/** As baked by `tools/blender/desk-laminate-bake.py` (its manifest checks these). */
export const LAMINATE_MAX_SLOPE = 0.08;
const LAMINATE_TEXTURE_USAGE = 0x06;
const ROUGHNESS_LIMIT = 1;

export interface LaminateLevel {
  data: Uint8ClampedArray;
  size: number;
}

const decode = (value: number) => ((value - 128) / 127) * LAMINATE_MAX_SLOPE;
const encode = (slope: number) =>
  Math.round(128 + (slope / LAMINATE_MAX_SLOPE) * 127);

/**
 * The next mip of a tile: slopes average, and the slope variance the
 * average loses becomes roughness (Toksvig), so a zoomed-out desk turns its
 * fine relief into a slightly rougher sheen instead of shimmering.
 */
export const downsampleLaminate = (level: LaminateLevel): LaminateLevel => {
  const size = Math.max(1, level.size / 2);
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sx = 0;
      let sy = 0;
      let squares = 0;
      let roughness = 0;
      for (let k = 0; k < 4; k += 1) {
        const px = Math.min(level.size - 1, x * 2 + (k % 2));
        const py = Math.min(level.size - 1, y * 2 + Math.floor(k / 2));
        const i = (py * level.size + px) * 4;
        const ax = decode(level.data[i] ?? 128);
        const ay = decode(level.data[i + 1] ?? 128);
        sx += ax / 4;
        sy += ay / 4;
        squares += (ax * ax + ay * ay) / 4;
        roughness += (level.data[i + 2] ?? 0) / 255 / 4;
      }
      const lost = Math.max(0, squares - sx * sx - sy * sy);
      // Roughness is alpha's root: add the lost variance to alpha squared.
      const alpha = Math.sqrt(roughness ** 4 + lost);
      const o = (y * size + x) * 4;
      data[o] = encode(sx);
      data[o + 1] = encode(sy);
      data[o + 2] = Math.round(
        Math.min(ROUGHNESS_LIMIT, Math.sqrt(alpha)) * 255
      );
      data[o + 3] = 255;
    }
  }
  return { data, size };
};

export const buildLaminateMips = (base: LaminateLevel) => {
  const levels = [base];
  let level = base;
  while (level.size > 1) {
    level = downsampleLaminate(level);
    levels.push(level);
  }
  return levels;
};

export const loadLaminateMap = async (device: GPUDevice) => {
  const bitmap = await loadLampBitmap(laminateUrl, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const size = bitmap.width;
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("No 2D context for the desk laminate");
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const levels = buildLaminateMips({
    data: context.getImageData(0, 0, size, size).data,
    size,
  });
  const texture = device.createTexture({
    format: "rgba8unorm",
    mipLevelCount: levels.length,
    size: [size, size],
    usage: LAMINATE_TEXTURE_USAGE,
  });
  levels.forEach((level, mipLevel) => {
    device.queue.writeTexture(
      { mipLevel, texture },
      level.data,
      { bytesPerRow: level.size * 4, rowsPerImage: level.size },
      [level.size, level.size]
    );
  });
  return texture;
};

/** A flat, average laminate when the map cannot load: the desk still draws. */
export const loadLaminateMapOrFlat = (device: GPUDevice) =>
  loadLaminateMap(device).catch(() => {
    const texture = device.createTexture({
      format: "rgba8unorm",
      size: [1, 1],
      usage: LAMINATE_TEXTURE_USAGE,
    });
    device.queue.writeTexture(
      { texture },
      new Uint8Array([128, 128, 158, 255]),
      { bytesPerRow: 4 },
      [1, 1]
    );
    return texture;
  });
