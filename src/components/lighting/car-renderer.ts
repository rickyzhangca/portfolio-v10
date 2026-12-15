import { carOutline } from "./car-outline";
import { createPrtTexture, padBitmap } from "./car-renderer-textures";
import type { CarMaps, CarSurface } from "./car-renderer-types";
import shaderSource, {
  CASTERS_OFFSET,
  RIG_OFFSET,
  UNIFORM_FLOATS,
} from "./car-shader.wgsl?receiver";
import { packReceiverProxies } from "./desk-proxies";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  createMipmappedTextureArray,
  createQuadPipeline,
  drawQuad,
  UNIFORM_USAGE,
} from "./gpu";
import { loadLampBitmap, loadPremultipliedBitmap } from "./lamp-bitmap";
import { packStudioRig } from "./lighting-rig";

const getPipeline = cachePerDevice(async (gpu) =>
  createQuadPipeline(gpu, await compileShader(gpu.device, shaderSource))
);

/**
 * Prepares the canvas that draws the car and its shadow. The context is
 * configured only once nothing can cancel the attachment.
 */
export const attachCar = async (
  canvas: HTMLCanvasElement,
  maps: CarMaps,
  signal: AbortSignal
): Promise<CarSurface> => {
  const [{ gpu, value: pipeline }, images, prtStrip] = await Promise.all([
    getPipeline(),
    Promise.all(
      [maps.photo, maps.normal, maps.surface].map(loadPremultipliedBitmap)
    ),
    loadLampBitmap(maps.prt, { colorSpaceConversion: "none" }),
  ]);
  const [photo] = images;
  if (!photo) {
    prtStrip.close();
    throw new Error("No car photo");
  }
  const imageWidth = photo.width;
  const outline = carOutline(photo);
  const pad = Math.ceil(Math.max(photo.width, photo.height) * 0.15) + 8;
  const bitmaps = await Promise.all(
    images.map((image) => padBitmap(image, pad))
  );
  if (signal.aborted) {
    prtStrip.close();
    for (const bitmap of bitmaps) {
      bitmap.close();
    }
    signal.throwIfAborted();
  }
  const texture = await createMipmappedTextureArray(gpu.device, bitmaps);
  if (signal.aborted) {
    prtStrip.close();
    texture.destroy();
    signal.throwIfAborted();
  }
  const prtTexture = createPrtTexture(gpu.device, prtStrip);
  if (signal.aborted) {
    texture.destroy();
    prtTexture.destroy();
    signal.throwIfAborted();
  }

  const buffer = gpu.device.createBuffer({
    size: UNIFORM_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });
  const sampler = gpu.device.createSampler({
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
  });
  const prtSampler = gpu.device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
  });
  const bindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer } },
      { binding: 1, resource: sampler },
      { binding: 2, resource: texture.createView({ dimension: "2d-array" }) },
      {
        binding: 3,
        resource: prtTexture.createView({ dimension: "2d-array" }),
      },
      { binding: 4, resource: prtSampler },
    ],
    layout: pipeline.getBindGroupLayout(0),
  });
  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(UNIFORM_FLOATS);

  return {
    destroy: () => {
      context.unconfigure();
      buffer.destroy();
      texture.destroy();
      prtTexture.destroy();
    },
    outline,
    render: (frame) => {
      // The shader sees the whole padded texture as the photo's rect.
      const [x, y, width, height] = frame.rect;
      const padPx = (pad * width) / imageWidth;
      data.set([
        frame.width,
        frame.height,
        frame.intensity,
        frame.surfaceHeight,
        frame.light.x,
        frame.light.y,
        frame.light.z,
        frame.drawBodyShadow ? 1 : 0,
        x - padPx,
        y - padPx,
        width + padPx * 2,
        height + padPx * 2,
        x,
        y,
        width,
        height,
      ]);
      for (const [index, light] of frame.glow.entries()) {
        data.set(
          [
            light.x,
            light.y,
            light.z,
            light.intensity,
            light.color[0],
            light.color[1],
            light.color[2],
            0,
          ],
          16 + index * 8
        );
      }
      packStudioRig(frame.rig, data, RIG_OFFSET);
      packReceiverProxies(frame.shadows, data, CASTERS_OFFSET, x, y);
      gpu.device.queue.writeBuffer(buffer, 0, data);
      drawQuad(gpu, canvas, context, pipeline, bindGroup, {
        height: frame.pixelHeight,
        width: frame.pixelWidth,
      });
    },
  };
};
export { packPrtStrip } from "./car-renderer-textures";
export type { CarFrame, CarMaps, CarSurface } from "./car-renderer-types";
