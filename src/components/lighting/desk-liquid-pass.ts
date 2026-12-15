import { LIQUID_SIZE, type liquidArrival } from "./desk-liquid.ts";

export const LIQUID_GROUP = 8;
export const STEP_BYTES = 16;
export const FIELD_FORMAT = "rgba16float";

export const createLiquidPass = (
  device: GPUDevice,
  pipeline: GPUComputePipeline,
  readback = false
) => {
  const size = { width: LIQUID_SIZE, height: LIQUID_SIZE };
  const path = device.createTexture({
    format: "rgba8unorm",
    size,
    usage: 0x06, // COPY_DST | TEXTURE_BINDING
  });
  const info = device.createBuffer({ size: STEP_BYTES, usage: 0x48 });
  // TEXTURE_BINDING | STORAGE_BINDING
  const fields = [0, 1].map(() =>
    device.createTexture({
      format: FIELD_FORMAT,
      size,
      usage: readback ? 0x0d : 0x0c,
    })
  );
  const views = fields.map((field) => field.createView());
  const groups = views.map((view, i) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: info } },
        { binding: 1, resource: path.createView() },
        { binding: 2, resource: views[1 - i] },
        { binding: 3, resource: view },
      ],
    })
  );
  let frame = 0;
  let width = 0;
  let height = 0;
  const step = new Float32Array(4);
  return {
    views,
    fields,
    pour(route: ReturnType<typeof liquidArrival>) {
      ({ width, height } = route);
      device.queue.writeTexture(
        { texture: path },
        route.pixels,
        { bytesPerRow: width * 4 },
        [width, height]
      );
      return { width, height };
    },
    get current() {
      return frame;
    },
    advance(encoder: GPUCommandEncoder, progress: number, dt: number) {
      step[0] = width;
      step[1] = height;
      step[2] = progress;
      step[3] = dt;
      device.queue.writeBuffer(info, 0, step);
      frame = 1 - frame;
      const pass = encoder.beginComputePass({ label: "Desk liquid" });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, groups[frame]);
      pass.dispatchWorkgroups(
        Math.ceil(width / LIQUID_GROUP),
        Math.ceil(height / LIQUID_GROUP)
      );
      pass.end();
      return frame;
    },
    destroy() {
      path.destroy();
      info.destroy();
      for (const field of fields) {
        field.destroy();
      }
    },
  };
};
