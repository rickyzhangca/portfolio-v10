import chassisUrl from "@/assets/id1/id1-chassis.webp";
import keysUrl from "@/assets/id1/id1-keys.webp";
import mapsUrl from "@/assets/id1/id1-maps.webp?no-inline";
import prtUrl from "@/assets/id1/id1-prt.webp?no-inline";
import { createMipmappedTextureArray, TEXTURE_USAGE } from "./gpu";
import { loadLampBitmap } from "./lamp-bitmap";

/** `id1-prt.webp`: 4 x 8 grey tiles, a row per texture layer (four a layer). */
export const PRT_COLUMNS = 4;
export const PRT_ROWS = 8;

const loadBitmap = (src: string) =>
  loadLampBitmap(src, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });

/** The chassis's and the movers' maps, stacked in the file, as two layers. */
export const loadMaps = async (device: GPUDevice) => {
  const sheet = await loadBitmap(mapsUrl);
  const height = sheet.height / 2;
  const layers = await Promise.all(
    [0, height].map((y) =>
      createImageBitmap(sheet, 0, y, sheet.width, height, {
        colorSpaceConversion: "none",
        premultiplyAlpha: "none",
      })
    )
  );
  sheet.close();
  return createMipmappedTextureArray(device, layers);
};

/** Cycles studio renders of both layers for path-traced bevel & cavity bounce. */
export const loadStudio = async (device: GPUDevice) => {
  const layers = await Promise.all([
    loadBitmap(chassisUrl),
    loadBitmap(keysUrl),
  ]);
  return createMipmappedTextureArray(device, layers);
};

/** Each row of grey tiles becomes one RGBA layer. */
export const loadPrt = async (device: GPUDevice) => {
  const sheet = await loadBitmap(prtUrl);
  const canvas = new OffscreenCanvas(sheet.width, sheet.height);
  const context = canvas.getContext("2d");
  if (!context) {
    sheet.close();
    throw new Error("No 2D context for the ID-1 bake");
  }
  context.drawImage(sheet, 0, 0);
  sheet.close();
  const { data, width } = context.getImageData(
    0,
    0,
    canvas.width,
    canvas.height
  );
  const tileWidth = Math.floor(width / PRT_COLUMNS);
  const tileHeight = Math.floor(canvas.height / PRT_ROWS);
  const layerBytes = tileWidth * tileHeight * 4;
  const packed = new Uint8Array(layerBytes * PRT_ROWS);
  for (let layer = 0; layer < PRT_ROWS; layer += 1) {
    for (let y = 0; y < tileHeight; y += 1) {
      const row = (layer * tileHeight + y) * width;
      const out = layer * layerBytes + y * tileWidth * 4;
      for (let x = 0; x < tileWidth; x += 1) {
        for (let channel = 0; channel < 4; channel += 1) {
          packed[out + x * 4 + channel] =
            data[(row + channel * tileWidth + x) * 4] ?? 0;
        }
      }
    }
  }
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [tileWidth, tileHeight, PRT_ROWS],
    usage: TEXTURE_USAGE,
  });
  device.queue.writeTexture(
    { texture },
    packed,
    { bytesPerRow: tileWidth * 4, rowsPerImage: tileHeight },
    [tileWidth, tileHeight, PRT_ROWS]
  );
  return texture;
};
