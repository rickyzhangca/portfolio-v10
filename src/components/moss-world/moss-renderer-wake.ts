import { FRAME_FLOATS, WAKE_GRID_H, WAKE_GRID_W } from "./moss-shaders";

const BUF_UNIFORM_COPY = 0x48;
const BUF_STORAGE_COPY = 0x88;
const TEX_STORAGE_SAMPLE = 0x0c;
const LIGHT_GRID = [128, 80, 48];

interface WakeOptions {
  cloudDetailView: GPUTextureView;
  cloudRaymarchLayout: GPUBindGroupLayout;
  cloudVolView: GPUTextureView;
  device: GPUDevice;
  lightPipeline: GPUComputePipeline;
  own: <T extends { destroy: () => void }>(resource: T) => T;
  repeatSampler: GPUSampler;
  wakeComputeLayout: GPUBindGroupLayout;
}

export const createWakeResources = ({
  cloudDetailView,
  cloudRaymarchLayout,
  cloudVolView,
  device,
  lightPipeline,
  own,
  repeatSampler,
  wakeComputeLayout,
}: WakeOptions) => {
  const wakeByteLength = WAKE_GRID_W * WAKE_GRID_H * 4 * 4;
  const wakeBufA = own(
    device.createBuffer({ size: wakeByteLength, usage: BUF_STORAGE_COPY })
  );
  const wakeBufB = own(
    device.createBuffer({ size: wakeByteLength, usage: BUF_STORAGE_COPY })
  );
  const frameBuffer = own(
    device.createBuffer({
      label: "Moss frame",
      size: FRAME_FLOATS * 4,
      usage: BUF_UNIFORM_COPY,
    })
  );
  const frameData = new Float32Array(FRAME_FLOATS);
  const wakeComputeBindGroups: [GPUBindGroup, GPUBindGroup] = [
    device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: { buffer: wakeBufA } },
        { binding: 2, resource: { buffer: wakeBufB } },
      ],
      layout: wakeComputeLayout,
    }),
    device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: { buffer: wakeBufB } },
        { binding: 2, resource: { buffer: wakeBufA } },
      ],
      layout: wakeComputeLayout,
    }),
  ];
  const light = own(
    device.createTexture({
      dimension: "3d",
      format: "rgba8unorm",
      label: "Moss sunlight",
      size: LIGHT_GRID,
      usage: TEX_STORAGE_SAMPLE,
    })
  ).createView();
  const bindCloud = (buffer: GPUBuffer) => {
    const entries = [
      { binding: 0, resource: { buffer: frameBuffer } },
      { binding: 1, resource: cloudVolView },
      { binding: 2, resource: { buffer } },
      { binding: 3, resource: repeatSampler },
      { binding: 4, resource: cloudDetailView },
    ];
    const bake = device.createBindGroup({
      entries: [...entries, { binding: 6, resource: light }],
      layout: lightPipeline.getBindGroupLayout(0),
    });
    return {
      bakeLight(pass: GPUComputePassEncoder) {
        pass.setPipeline(lightPipeline);
        pass.setBindGroup(0, bake);
        pass.dispatchWorkgroups(
          LIGHT_GRID[0] / 4,
          LIGHT_GRID[1] / 4,
          LIGHT_GRID[2] / 4
        );
      },
      group: device.createBindGroup({
        entries: [...entries, { binding: 5, resource: light }],
        layout: cloudRaymarchLayout,
      }),
    };
  };
  return {
    cloudRaymarchBindGroups: [
      bindCloud(wakeBufB),
      bindCloud(wakeBufA),
    ] as const,
    frameBuffer,
    frameData,
    wakeComputeBindGroups,
  };
};
