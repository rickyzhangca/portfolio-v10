import curlUrl from "@/assets/paper/paper-curl.webp?no-inline";
import { loadLampBitmap } from "./lamp-bitmap";

/** GPUTextureUsage.COPY_DST | TEXTURE_BINDING */
const CURL_TEXTURE_USAGE = 0x06;
/** `paper-curl.webp`: the sheet's and the sticky note's tiles side by side. */
const CURL_TILES = 2;

const HALF_SIGN = 0x80_00;
const HALF_MANTISSA = 1024;
const HALF_MAX_BITS = 0x7b_ff;
const HALF_MIN_NORMAL = 2 ** -14;
const HALF_SUBNORMAL_STEP = 2 ** -24;

/** IEEE half float bits of value (round to nearest, no NaN or infinities). */
export const toHalf = (value: number) => {
  const sign = value < 0 ? HALF_SIGN : 0;
  const size = Math.abs(value);
  if (size < HALF_MIN_NORMAL) {
    return sign + Math.round(size / HALF_SUBNORMAL_STEP);
  }
  let exponent = Math.floor(Math.log2(size));
  let mantissa = Math.round((size / 2 ** exponent - 1) * HALF_MANTISSA);
  if (mantissa === HALF_MANTISSA) {
    exponent += 1;
    mantissa = 0;
  }
  if (exponent > 15) {
    return sign + HALF_MAX_BITS;
  }
  return sign + (exponent + 15) * HALF_MANTISSA + mantissa;
};

/**
 * Unpacks the bake's 16-bit heights (R high byte, G low) and desk AO (B)
 * into half floats: height over its peak, its slopes per frame width and
 * height (central differences, inside each tile), and the AO.
 */
export const packCurlMap = (
  source: Uint8ClampedArray,
  width: number,
  height: number
) => {
  const tile = width / CURL_TILES;
  const heightAt = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return ((source[i] ?? 0) * 256 + (source[i + 1] ?? 0)) / 65_535;
  };
  const out = new Uint16Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = Math.floor(x / tile) * tile;
      const left = Math.max(x - 1, start);
      const right = Math.min(x + 1, start + tile - 1);
      const up = Math.max(y - 1, 0);
      const down = Math.min(y + 1, height - 1);
      const dx =
        ((heightAt(right, y) - heightAt(left, y)) * tile) / (right - left);
      const dy = ((heightAt(x, down) - heightAt(x, up)) * height) / (down - up);
      const o = (y * width + x) * 4;
      out[o] = toHalf(heightAt(x, y));
      out[o + 1] = toHalf(dx);
      out[o + 2] = toHalf(dy);
      out[o + 3] = toHalf((source[o + 2] ?? 255) / 255);
    }
  }
  return out;
};

/** The baked curls as an rgba16float texture: height, slope x, y, desk AO. */
export const loadCurlMap = async (device: GPUDevice) => {
  const bitmap = await loadLampBitmap(curlUrl, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const { height, width } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("No 2D context for the paper curls");
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const data = packCurlMap(
    context.getImageData(0, 0, width, height).data,
    width,
    height
  );
  const texture = device.createTexture({
    format: "rgba16float",
    size: [width, height],
    usage: CURL_TEXTURE_USAGE,
  });
  device.queue.writeTexture(
    { texture },
    data,
    { bytesPerRow: width * 8, rowsPerImage: height },
    [width, height]
  );
  return texture;
};

/**
 * The baked curls, or a 1 x 1 texture the shader reads as "no map" (it
 * keeps its analytic curl): a failed fetch must not take paper lighting
 * down with it.
 */
export const loadCurlMapOrNone = (device: GPUDevice) =>
  loadCurlMap(device).catch(() =>
    device.createTexture({
      format: "rgba16float",
      size: [1, 1],
      usage: CURL_TEXTURE_USAGE,
    })
  );
