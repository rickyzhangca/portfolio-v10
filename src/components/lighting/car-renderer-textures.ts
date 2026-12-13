import { TEXTURE_USAGE } from "./gpu";

/**
 * 6 directional ring lights at 32°, zenith, hemispherical ambient sky, 6 more
 * at a grazing 10°, and the surface's height (tools/render-car-prt.py).
 */
export const PRT_TILES = 15;

/** Four tiles to an RGBA layer. */
export const PRT_LAYERS = Math.ceil(PRT_TILES / 4);

// Surrounds the image with transparent texels. The car fills its photo to
// the edge, so wide shadow taps read the clamped edge of coarse mip levels
// and the shadow broke into stepped blocks.
export const padBitmap = (bitmap: ImageBitmap, pad: number) => {
  const canvas = new OffscreenCanvas(
    bitmap.width + pad * 2,
    bitmap.height + pad * 2
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for texture padding");
  }
  context.drawImage(bitmap, pad, pad);
  bitmap.close();
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

// Unpacks the grayscale Cycles PRT strip into RGBA layers, four tiles each
// (layer 0: ring 0..3; 1: ring 4..5, zenith, ambient sky; 2: low ring 0..3;
// 3: low ring 4..5, height, nothing).
export const packPrtStrip = (
  source: Uint8ClampedArray,
  stripWidth: number,
  tileHeight: number
) => {
  const tileWidth = Math.max(1, Math.floor(stripWidth / PRT_TILES));
  const stride = stripWidth * 4;
  const layerBytes = tileWidth * tileHeight * 4;
  const packed = new Uint8Array(layerBytes * PRT_LAYERS);
  for (let y = 0; y < tileHeight; y += 1) {
    const rowOffset = y * stride;
    const dstRow = y * tileWidth * 4;
    for (let x = 0; x < tileWidth; x += 1) {
      const dst = dstRow + x * 4;
      for (let tile = 0; tile < PRT_TILES; tile += 1) {
        const layer = Math.floor(tile / 4);
        packed[layer * layerBytes + dst + (tile % 4)] =
          source[rowOffset + (tile * tileWidth + x) * 4] ?? 0;
      }
    }
  }
  return { packed, tileWidth };
};

export const createPrtTexture = (device: GPUDevice, strip: ImageBitmap) => {
  const stripWidth = strip.width;
  const tileHeight = Math.max(1, strip.height);
  const canvas = new OffscreenCanvas(stripWidth, tileHeight);
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for PRT unpacking");
  }
  context.drawImage(strip, 0, 0);
  const source = context.getImageData(0, 0, stripWidth, tileHeight).data;
  strip.close();

  const { packed, tileWidth } = packPrtStrip(source, stripWidth, tileHeight);
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [tileWidth, tileHeight, PRT_LAYERS],
    usage: TEXTURE_USAGE,
  });
  device.queue.writeTexture(
    { texture },
    packed,
    { bytesPerRow: tileWidth * 4, rowsPerImage: tileHeight },
    [tileWidth, tileHeight, PRT_LAYERS]
  );
  return texture;
};
