import { TEXTURE_USAGE } from "./gpu";
import { loadLampBitmap } from "./lamp-bitmap";

/**
 * A logo's process baked as relief by tools/blender/folder-logo-bake.py: a
 * grey strip of desk normal x, desk normal y, Cycles AO and height tiles.
 */
export const RELIEF_TILES = 4;

/** Interleaves the strip's tiles into one RGBA image, a tile per channel. */
export const packReliefStrip = (
  source: Uint8ClampedArray,
  stripWidth: number,
  height: number
) => {
  const tileWidth = Math.max(1, Math.floor(stripWidth / RELIEF_TILES));
  const packed = new Uint8Array(tileWidth * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < tileWidth; x += 1) {
      for (let tile = 0; tile < RELIEF_TILES; tile += 1) {
        packed[(y * tileWidth + x) * 4 + tile] =
          source[(y * stripWidth + tile * tileWidth + x) * 4] ?? 0;
      }
    }
  }
  return { packed, tileWidth };
};

export const loadReliefTexture = async (device: GPUDevice, src: string) => {
  const strip = await loadLampBitmap(src, { colorSpaceConversion: "none" });
  const canvas = new OffscreenCanvas(strip.width, strip.height);
  const context = canvas.getContext("2d");
  if (!context) {
    strip.close();
    throw new Error("No 2D context for the logo relief");
  }
  context.drawImage(strip, 0, 0);
  const source = context.getImageData(0, 0, strip.width, strip.height).data;
  const { height } = strip;
  strip.close();
  const { packed, tileWidth } = packReliefStrip(source, canvas.width, height);
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [tileWidth, height],
    usage: TEXTURE_USAGE,
  });
  device.queue.writeTexture(
    { texture },
    packed,
    { bytesPerRow: tileWidth * 4, rowsPerImage: height },
    [tileWidth, height]
  );
  return texture;
};
