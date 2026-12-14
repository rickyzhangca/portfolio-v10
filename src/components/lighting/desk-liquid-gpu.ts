import { LIQUID_SIZE, liquidArrival } from "./desk-liquid";
import source from "./desk-liquid.wgsl?raw";
import { getDeskProxies } from "./desk-proxies";
import { compileShader, TEXTURE_USAGE, UNIFORM_USAGE } from "./gpu";

export const buildLiquidPipeline = async (device: GPUDevice) =>
  device.createComputePipelineAsync({
    compute: {
      entryPoint: "advance",
      module: await compileShader(device, source),
    },
    layout: "auto",
  });

export const createLiquidSurface = (
  device: GPUDevice,
  pipeline: GPUComputePipeline
) => {
  const size = { width: LIQUID_SIZE, height: LIQUID_SIZE };
  const path = device.createTexture({
    format: "rgba8unorm",
    size,
    usage: TEXTURE_USAGE,
  });
  const info = device.createBuffer({ size: 16, usage: UNIFORM_USAGE });
  // TEXTURE_BINDING | STORAGE_BINDING
  const fields = [0, 1].map(() =>
    device.createTexture({ format: "rgba16float", size, usage: 0x0c })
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
  let previous = 0;
  const step = new Float32Array(4);
  return {
    views,
    pour() {
      const { width, height, pixels } = liquidArrival(
        window.innerWidth,
        window.innerHeight,
        getDeskProxies().filter((p) => p.planeOwned && p.opacity > 0.5)
      );
      device.queue.writeTexture(
        { texture: path },
        pixels,
        { bytesPerRow: width * 4 },
        [width, height]
      );
      previous = 0;
      return { width, height };
    },
    advance(encoder: GPUCommandEncoder, data: Float32Array) {
      if (!data[27]) {
        return frame;
      }
      const now = performance.now();
      step.set(data.subarray(24, 27));
      step[3] = previous ? Math.min(1.33, (now - previous) * 0.06) : 0;
      previous = now;
      device.queue.writeBuffer(info, 0, step);
      frame = 1 - frame;
      const pass = encoder.beginComputePass({ label: "Desk liquid" });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, groups[frame]);
      pass.dispatchWorkgroups(Math.ceil(step[0] / 8), Math.ceil(step[1] / 8));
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
