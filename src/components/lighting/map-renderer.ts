import { type LocalShadowProxy, packReceiverProxies } from "./desk-proxies";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  createQuadPipeline,
  drawQuad,
  UNIFORM_USAGE,
} from "./gpu";
import { type LocalStudioRig, packStudioRig } from "./lighting-rig";
import shaderSource, {
  CASTERS_OFFSET,
  RIG_OFFSET,
  UNIFORM_FLOATS,
} from "./map-shader.wgsl?receiver";

export interface MapFrame {
  height: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  /** Canvas overhang past the map cover on each side, in local px. */
  margin: number;
  pixelHeight: number;
  pixelWidth: number;
  radius: number;
  /** Height of the map cover's top face above z = 0, in local px. */
  receiverZ: number;
  /** World-consistent StudioRig in surface-local px. */
  rig: LocalStudioRig;
  shadows: readonly LocalShadowProxy[];
  width: number;
}

export interface MapSurface {
  destroy: () => void;
  render: (frame: MapFrame) => void;
}

const getResources = cachePerDevice(async (gpu) => {
  const module = await compileShader(gpu.device, shaderSource);
  const pipeline = await createQuadPipeline(gpu, module);
  return { pipeline };
});

/**
 * Prepares the canvas that lights the folded Tiny Toronto street map's cover:
 * one flat printed panel with a rolled cut edge.
 */
export const attachMap = async (
  canvas: HTMLCanvasElement,
  signal: AbortSignal
): Promise<MapSurface> => {
  const {
    gpu,
    value: { pipeline },
  } = await getResources();
  signal.throwIfAborted();

  const buffer = gpu.device.createBuffer({
    size: UNIFORM_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });
  const bindGroup = gpu.device.createBindGroup({
    entries: [{ binding: 0, resource: { buffer } }],
    layout: pipeline.getBindGroupLayout(0),
  });
  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(UNIFORM_FLOATS);

  return {
    destroy: () => {
      context.unconfigure();
      buffer.destroy();
    },
    render: (frame) => {
      data.set([
        frame.width,
        frame.height,
        frame.intensity,
        frame.margin,
        frame.light.x,
        frame.light.y,
        frame.light.z,
        frame.receiverZ,
        frame.radius,
        0,
        0,
        0,
      ]);
      packStudioRig(frame.rig, data, RIG_OFFSET);
      packReceiverProxies(frame.shadows, data, CASTERS_OFFSET);
      gpu.device.queue.writeBuffer(buffer, 0, data);
      drawQuad(gpu, canvas, context, pipeline, bindGroup, {
        height: frame.pixelHeight,
        width: frame.pixelWidth,
      });
    },
  };
};
