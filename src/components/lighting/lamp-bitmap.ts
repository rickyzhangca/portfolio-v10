// Use the same image request as the DOM card or its preload. A separate
// fetch can transfer the file twice when the HTTP cache isn't available.
export async function loadLampBitmap(
  src: string,
  options?: ImageBitmapOptions,
  signal?: AbortSignal
) {
  signal?.throwIfAborted();
  const image = new Image();
  image.src = src;
  await image.decode();
  signal?.throwIfAborted();
  return createImageBitmap(image, options);
}

export const loadPremultipliedBitmap = (src: string) =>
  loadLampBitmap(src, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
