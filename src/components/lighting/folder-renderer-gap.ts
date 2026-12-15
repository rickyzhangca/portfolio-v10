import { RENDER_TARGET_USAGE } from "./folder-renderer-constants";
import { encodeBakePass } from "./folder-renderer-passes";

// The gap depends on the shared sleeve and local dimensions, not the cards,
// tint or maximum blur radius. Both blur axes use the same pixel grid.
export const createFrostGapCache = (
  device: GPUDevice,
  pipeline: GPURenderPipeline,
  frostMaps: GPUTexture,
  sampler: GPUSampler
) => {
  const grids = new Map<
    string,
    { height: number; view: GPUTextureView; width: number }
  >();
  return (width: number, height: number, buffer: GPUBuffer) => {
    const key = `${width}x${height}`;
    let grid = grids.get(key);
    if (!grid) {
      const texture = device.createTexture({
        format: "r32float",
        size: [width, height],
        usage: RENDER_TARGET_USAGE,
      });
      grid = {
        height: Number.NaN,
        view: texture.createView(),
        width: Number.NaN,
      };
      grids.set(key, grid);
    }
    const target = grid;
    const group = device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer } },
        { binding: 2, resource: sampler },
        { binding: 7, resource: frostMaps.createView() },
      ],
      layout: pipeline.getBindGroupLayout(0),
    });
    return {
      view: target.view,
      prepare(
        encoder: GPUCommandEncoder,
        size: { width: number; height: number }
      ) {
        if (target.width === size.width && target.height === size.height) {
          return;
        }
        encodeBakePass(encoder, pipeline, group, target.view);
        target.width = size.width;
        target.height = size.height;
      },
    };
  };
};
