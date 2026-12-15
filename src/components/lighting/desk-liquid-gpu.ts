import { liquidArrival, WAVE } from "./desk-liquid";
import source from "./desk-liquid.wgsl?shader";
import { createLiquidPass } from "./desk-liquid-pass";
import { getDeskProxies } from "./desk-proxies";
import { compileShader } from "./gpu";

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
  const pass = createLiquidPass(device, pipeline);
  let previous = 0;
  return {
    views: pass.views,
    destroy: pass.destroy,
    pour() {
      previous = 0;
      return pass.pour(
        liquidArrival(
          window.innerWidth,
          window.innerHeight,
          getDeskProxies().filter((p) => p.planeOwned && p.opacity > 0.5)
        )
      );
    },
    advance(encoder: GPUCommandEncoder, data: Float32Array) {
      if (!data[WAVE.direction]) {
        return pass.current;
      }
      const now = performance.now();
      const dt = previous ? Math.min(1.33, (now - previous) * 0.06) : 0;
      previous = now;
      return pass.advance(encoder, data[WAVE.progress], dt);
    },
  };
};
