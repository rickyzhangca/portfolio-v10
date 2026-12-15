import type {
  PipelineSample,
  trackPipelines,
} from "./gpu-profile-pipelines.ts";
import type { createTimer, PassSample } from "./gpu-profile-timestamps.ts";

export interface ProfileWindow extends Window {
  deskProfile: ReturnType<typeof installProfile>;
}

// Serialized into Playwright's init script, before the desk requests a device.
export function installProfile(
  makeTimer: typeof createTimer,
  pipelines: typeof trackPipelines
) {
  const phase = () => ({
    bufferBytes: 0,
    buffers: 0,
    bufferWriteBytes: 0,
    bufferWrites: 0,
    passes: [] as PassSample[],
    submits: 0,
    textures: 0,
    textureTexelsBaseLevel: 0,
  });
  const startup = phase();
  const sweep = phase();
  let active = startup;
  let recording = true;
  const creations: PipelineSample[] = [];
  const timers: ReturnType<typeof createTimer>[] = [];
  const errors: string[] = [];

  function observe(device: GPUDevice) {
    const timer = makeTimer(device);
    timers.push(timer);
    const names = pipelines(device, creations);
    device.addEventListener("uncapturederror", (event) => {
      errors.push(event.error.message);
    });
    const buffer = device.createBuffer.bind(device);
    device.createBuffer = (descriptor) => {
      if (recording) {
        active.buffers += 1;
        active.bufferBytes += descriptor.size;
      }
      return buffer(descriptor);
    };
    const texture = device.createTexture.bind(device);
    device.createTexture = (descriptor) => {
      const result = texture(descriptor);
      if (recording) {
        active.textures += 1;
        active.textureTexelsBaseLevel +=
          result.width * result.height * result.depthOrArrayLayers;
      }
      return result;
    };
    const { queue } = device;
    const write = queue.writeBuffer.bind(queue);
    queue.writeBuffer = (target, offset, data, start, size) => {
      if (recording) {
        const stride =
          "BYTES_PER_ELEMENT" in data ? Number(data.BYTES_PER_ELEMENT) : 1;
        active.bufferWrites += 1;
        active.bufferWriteBytes +=
          size === undefined
            ? data.byteLength - (start ?? 0) * stride
            : size * stride;
      }
      write(target, offset, data, start, size);
    };
    const submit = queue.submit.bind(queue);
    queue.submit = (commands) => {
      if (recording) {
        active.submits += 1;
      }
      submit(commands);
    };

    function sample(kind: PassSample["kind"], label?: string) {
      const item: PassSample = {
        dispatches: 0,
        draws: 0,
        kind,
        name: label || "unlabelled",
      };
      active.passes.push(item);
      return item;
    }
    function countCalls<T extends object>(
      pass: T,
      keys: (keyof T)[],
      increment: () => void
    ) {
      for (const key of keys) {
        const method = pass[key];
        if (typeof method === "function") {
          Reflect.set(pass, key, (...args: unknown[]) => {
            increment();
            return Reflect.apply(method, pass, args);
          });
        }
      }
    }
    const createEncoder = device.createCommandEncoder.bind(device);
    device.createCommandEncoder = (descriptor) => {
      const encoder = createEncoder(descriptor);
      if (!recording) {
        return encoder;
      }
      const render = encoder.beginRenderPass.bind(encoder);
      encoder.beginRenderPass = (desc) => {
        const item = sample("render", desc.label);
        const pass = render({
          ...desc,
          timestampWrites: desc.timestampWrites ?? timer.timestamps(item),
        });
        const set = pass.setPipeline.bind(pass);
        pass.setPipeline = (pipeline) => {
          item.name = desc.label || names.get(pipeline) || item.name;
          set(pipeline);
        };
        countCalls(
          pass,
          ["draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect"],
          () => {
            item.draws += 1;
          }
        );
        return pass;
      };
      const compute = encoder.beginComputePass.bind(encoder);
      encoder.beginComputePass = (desc = {}) => {
        const item = sample("compute", desc.label);
        const pass = compute({
          ...desc,
          timestampWrites: desc.timestampWrites ?? timer.timestamps(item),
        });
        const set = pass.setPipeline.bind(pass);
        pass.setPipeline = (pipeline) => {
          item.name = desc.label || names.get(pipeline) || item.name;
          set(pipeline);
        };
        countCalls(
          pass,
          ["dispatchWorkgroups", "dispatchWorkgroupsIndirect"],
          () => {
            item.dispatches += 1;
          }
        );
        return pass;
      };
      return encoder;
    };
  }
  if (typeof GPUAdapter !== "undefined") {
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (desc = {}) {
      const features = new Set(desc.requiredFeatures);
      if (this.features.has("timestamp-query")) {
        features.add("timestamp-query");
      }
      const device = await request.call(this, {
        ...desc,
        requiredFeatures: [...features],
      });
      observe(device);
      return device;
    };
  }
  return {
    beginSweep() {
      active = sweep;
    },
    async finish() {
      recording = false;
      await Promise.all(timers.map((timer) => timer.read()));
      return {
        creations,
        errors,
        startup,
        sweep,
        timestampQuery: timers.length
          ? timers.map((timer) => (timer.supported ? "enabled" : "unsupported"))
          : ["no WebGPU device"],
      };
    },
  };
}
