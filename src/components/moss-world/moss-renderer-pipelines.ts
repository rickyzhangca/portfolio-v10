import { compileShader } from "@/components/lighting/gpu";
import type { createMossLayouts } from "./moss-renderer-layouts";
import ASCII_DRAW_WGSL from "./shaders/ascii-draw.wgsl?shader";
import ASCII_REDUCE_WGSL from "./shaders/ascii-reduce.wgsl?shader";
import BLUR_WGSL from "./shaders/blur.wgsl?shader";
import CLOUD_DETAIL_3D_WGSL from "./shaders/cloud-detail-3d.wgsl?shader";
import CLOUD_NOISE_3D_WGSL from "./shaders/cloud-noise-3d.wgsl?shader";
import CLOUD_PRESENT_WGSL from "./shaders/cloud-present.wgsl?shader";
import CLOUD_RAYMARCH_WGSL from "./shaders/cloud-raymarch.wgsl?shader";
import COMPOSITE_WGSL from "./shaders/composite.wgsl?shader";
import DOWNSAMPLE_WGSL from "./shaders/downsample.wgsl?shader";
import IPAD_PRO_WGSL from "./shaders/ipad-pro.wgsl?shader";
import MIPMAP_WGSL from "./shaders/mipmap.wgsl?shader";
import WAKE_COMPUTE_WGSL from "./shaders/wake-compute.wgsl?shader";

type MossLayouts = ReturnType<typeof createMossLayouts>;

export const requestOnDemand = <T>(
  load: () => Promise<T>,
  warn: string,
  ready: () => void
) => {
  let value: T | null = null;
  let requested = false;
  return (needed: boolean) => {
    if (needed && !requested) {
      requested = true;
      load()
        .then((result) => {
          value = result;
          ready();
        })
        .catch((error: unknown) => console.warn(warn, error));
    }
    return needed ? value : null;
  };
};

const rgba8 = { format: "rgba8unorm" } satisfies GPUColorTargetState;
const rgba16 = { format: "rgba16float" } satisfies GPUColorTargetState;

const layout = (device: GPUDevice, group: GPUBindGroupLayout) =>
  device.createPipelineLayout({ bindGroupLayouts: [group] });

const render = async (
  device: GPUDevice,
  shader: string | Promise<GPUShaderModule>,
  pipelineLayout: GPUPipelineLayout,
  targets: GPUColorTargetState[],
  entryPoint = "fs_main"
) => {
  const module = await (typeof shader === "string"
    ? compileShader(device, shader)
    : shader);
  return device.createRenderPipelineAsync({
    fragment: { entryPoint, module, targets },
    layout: pipelineLayout,
    primitive: { topology: "triangle-list" },
    vertex: { entryPoint: "vs_main", module },
  });
};

const compute = async (
  device: GPUDevice,
  shader: string | Promise<GPUShaderModule>,
  pipelineLayout: GPUPipelineLayout | "auto"
) => {
  const module = await (typeof shader === "string"
    ? compileShader(device, shader)
    : shader);
  return device.createComputePipelineAsync({
    compute: { entryPoint: "cs_main", module },
    layout: pipelineLayout,
  });
};

export const createMossPipelines = (
  device: GPUDevice,
  format: GPUTextureFormat,
  layouts: MossLayouts
) => {
  const blend = { dstFactor: "one-minus-src-alpha", srcFactor: "one" } as const;
  const clouds = compileShader(device, CLOUD_RAYMARCH_WGSL);
  return {
    frames: Promise.all([
      compute(
        device,
        WAKE_COMPUTE_WGSL,
        layout(device, layouts.wakeComputeLayout)
      ),
      render(device, clouds, layout(device, layouts.cloudRaymarchLayout), [
        rgba16,
        rgba16,
      ]),
      render(device, ASCII_REDUCE_WGSL, layouts.twoTexFramePipelineLayout, [
        rgba16,
      ]),
      render(device, ASCII_DRAW_WGSL, layout(device, layouts.asciiDrawLayout), [
        rgba8,
      ]),
      render(device, IPAD_PRO_WGSL, layout(device, layouts.ipadProLayout), [
        { blend: { alpha: blend, color: blend }, format: rgba8.format },
      ]),
      render(device, COMPOSITE_WGSL, layouts.twoTexFramePipelineLayout, [
        { format },
      ]),
      compute(device, clouds, "auto"),
    ]),
    mip: render(device, MIPMAP_WGSL, layout(device, layouts.singleTexLayout), [
      rgba8,
    ]),
    noise: Promise.all([
      compute(device, CLOUD_NOISE_3D_WGSL, layouts.cloudNoisePipelineLayout),
      compute(device, CLOUD_DETAIL_3D_WGSL, layouts.cloudNoisePipelineLayout),
    ]),
    volume: () => createMossVolumePipelines(device, layouts, clouds),
  };
};

export const createMossVolumePipelines = async (
  device: GPUDevice,
  layouts: MossLayouts,
  clouds: Promise<GPUShaderModule>
) => {
  const [raymarch, present] = await Promise.all([
    render(
      device,
      clouds,
      layout(device, layouts.cloudRaymarchLayout),
      [rgba16],
      "fs_volume"
    ),
    render(device, CLOUD_PRESENT_WGSL, layouts.oneTexFramePipelineLayout, [
      rgba8,
    ]),
  ]);
  return { present, raymarch };
};

export const createMossBlurPipelines = async (
  device: GPUDevice,
  layouts: MossLayouts
) => {
  const singleTex = layout(device, layouts.singleTexLayout);
  const blur = compileShader(device, BLUR_WGSL);
  const [downsample, horizontal, vertical] = await Promise.all([
    render(device, DOWNSAMPLE_WGSL, singleTex, [rgba8]),
    render(device, blur, singleTex, [rgba8], "horizontal"),
    render(device, blur, singleTex, [rgba8], "vertical"),
  ]);
  return { downsample, horizontal, vertical };
};
