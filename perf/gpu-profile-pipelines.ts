export interface PipelineSample {
  method: string;
  name: string;
  wallMs?: number;
}

export function trackPipelines(device: GPUDevice, samples: PipelineSample[]) {
  const modules = new WeakMap<GPUShaderModule, string>();
  const names = new WeakMap<GPUPipelineBase, string>();
  const createModule = device.createShaderModule.bind(device);
  device.createShaderModule = (descriptor) => {
    const module = createModule(descriptor);
    // Desk quad pipelines are unlabelled and all use the same "fs" entry.
    const family = descriptor.code.startsWith("// ")
      ? descriptor.code.split("\n", 1)[0].slice(3)
      : "shader";
    modules.set(module, descriptor.label || family);
    return module;
  };

  function record(
    method: string,
    descriptor: GPUComputePipelineDescriptor | GPURenderPipelineDescriptor
  ) {
    const stage =
      "compute" in descriptor
        ? descriptor.compute
        : (descriptor.fragment ?? descriptor.vertex);
    const shader = modules.get(stage.module) ?? "unknown";
    const name = descriptor.label || `${shader}.${stage.entryPoint ?? "main"}`;
    const sample: PipelineSample = { method, name };
    samples.push(sample);
    const start = performance.now();
    return <T extends GPUPipelineBase>(pipeline: T) => {
      sample.wallMs = performance.now() - start;
      names.set(pipeline, name);
      return pipeline;
    };
  }

  const render = device.createRenderPipeline.bind(device);
  const compute = device.createComputePipeline.bind(device);
  const renderAsync = device.createRenderPipelineAsync.bind(device);
  const computeAsync = device.createComputePipelineAsync.bind(device);
  device.createRenderPipeline = (desc) => record("render", desc)(render(desc));
  device.createComputePipeline = (desc) =>
    record("compute", desc)(compute(desc));
  device.createRenderPipelineAsync = (desc) => {
    const finish = record("renderAsync", desc);
    return renderAsync(desc).then(finish);
  };
  device.createComputePipelineAsync = (desc) => {
    const finish = record("computeAsync", desc);
    return computeAsync(desc).then(finish);
  };
  return names;
}
