import { OUTLINE_SLICES, type ShadowOutline } from "./desk-proxies-types";

/** Sample the unpadded body once, before the renderer closes the bitmap. */
export const carOutline = (photo: ImageBitmap): ShadowOutline => {
  const rows = 128;
  const canvas = new OffscreenCanvas(OUTLINE_SLICES, rows);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("No 2D context for the car silhouette");
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, 0, 0, OUTLINE_SLICES, rows);
  const { data } = ctx.getImageData(0, 0, OUTLINE_SLICES, rows);
  const spans = new Float32Array(OUTLINE_SLICES * 2);
  for (let x = 0; x < OUTLINE_SLICES; x += 1) {
    let top = rows;
    let bottom = 0;
    for (let y = 0; y < rows; y += 1) {
      if (data[(y * OUTLINE_SLICES + x) * 4 + 3] >= 128) {
        top = Math.min(top, y);
        bottom = y + 1;
      }
    }
    spans[x * 2] = (2 * top) / rows - 1;
    spans[x * 2 + 1] = (2 * bottom) / rows - 1;
  }
  return { cx: 0, cy: 0, key: "car", spans };
};
