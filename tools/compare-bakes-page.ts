export interface LaminateReliefRequest {
  /** The albedo the day output adds light in (LAMINATE_DAY_ALBEDO's red). */
  albedo: number;
  /** Screen px over the tile: x right, y down, z up. */
  lights: number[][];
  oak: boolean;
  shader: string;
  totalFloats: number;
}

type Surface =
  | { image: string }
  | {
      device: GPUDevice;
      pixels: Uint8Array<ArrayBuffer>;
      width: number;
      height: number;
    };

/**
 * Playwright serializes this function: keep it self-contained. Chromium
 * decodes WebP; Node supplies a device and decoded pixels. Both run one
 * pipeline over the same tile, without casters, returning top-down relief.
 */
export const renderLaminateRelief = async ({
  albedo,
  lights,
  oak,
  shader,
  totalFloats,
  surface,
}: LaminateReliefRequest & { surface: Surface }) => {
  // Constants live in here: Playwright sends only this function's source.
  const TILE = 512;
  // GPUTextureUsage and friends, summed (Biome forbids bitwise or).
  const TEXTURE_SOURCE = 0x04 + 0x02 + 0x10; // binding, copy, attachment
  const TEXTURE_TARGET = 0x10 + 0x01; // RENDER_ATTACHMENT + COPY_SRC
  const UNIFORM_BUFFER = 0x40 + 0x08; // UNIFORM + COPY_DST
  const READ_BUFFER = 0x08 + 0x01; // COPY_DST + MAP_READ
  const MAP_READ = 0x01; // GPUMapMode.READ
  const device =
    "device" in surface
      ? surface.device
      : await (await navigator.gpu?.requestAdapter())?.requestDevice();
  if (!device) {
    throw new Error("No WebGPU adapter");
  }
  try {
    const bitmap =
      "image" in surface
        ? await createImageBitmap(
            new Blob([
              Uint8Array.from(atob(surface.image), (char) =>
                char.charCodeAt(0)
              ),
            ]),
            {
              colorSpaceConversion: "none",
              premultiplyAlpha: "none",
            }
          )
        : surface;
    const laminate = device.createTexture({
      format: "rgba8unorm",
      size: [bitmap.width, bitmap.height],
      usage: TEXTURE_SOURCE,
    });
    if ("pixels" in bitmap) {
      device.queue.writeTexture(
        { texture: laminate },
        bitmap.pixels,
        { bytesPerRow: bitmap.width * 4 },
        [bitmap.width, bitmap.height]
      );
    } else {
      device.queue.copyExternalImageToTexture(
        { source: bitmap },
        { texture: laminate, premultipliedAlpha: true },
        [bitmap.width, bitmap.height]
      );
    }

    const module = device.createShaderModule({ code: shader });
    const pipeline = await device.createRenderPipelineAsync({
      fragment: {
        constants: { RELIEF_ONLY: 1 },
        entryPoint: "fs",
        module,
        targets: [{ format: "rgba32float" }],
      },
      layout: "auto",
      primitive: { topology: "triangle-strip" },
      vertex: { entryPoint: "vs", module },
    });
    const globals = new Float32Array(totalFloats);
    // viewport (size, casters, intensity), light (xyz, camera scale), then
    // nocturne, desk origin and the strip, all at rest by day.
    globals.set([TILE, TILE, 0, 1, 0, 0, 0, 1]);
    globals.set([0, 0, 1, 1], 12);
    // Match the Cycles crop at one screen pixel per source texel.
    globals[23] = oak ? bitmap.width : 0;
    const buffer = device.createBuffer({
      size: globals.byteLength,
      usage: UNIFORM_BUFFER,
    });
    const bindGroup = device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer } },
        { binding: 1, resource: laminate.createView() },
        // Relief-only mode never evaluates the fibre lobe.
        { binding: 3, resource: laminate.createView() },
        {
          binding: 2,
          resource: device.createSampler({
            addressModeU: "repeat",
            addressModeV: "repeat",
            magFilter: "linear",
            minFilter: "linear",
          }),
        },
      ],
      layout: pipeline.getBindGroupLayout(0),
    });
    const target = device.createTexture({
      format: "rgba32float",
      size: [TILE, TILE],
      usage: TEXTURE_TARGET,
    });
    const frameBytes = TILE * TILE * 16;
    const readback = device.createBuffer({
      size: lights.length * frameBytes,
      usage: READ_BUFFER,
    });
    for (const [index, light] of lights.entries()) {
      globals.set(light, 4);
      device.queue.writeBuffer(buffer, 0, globals);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            clearValue: [0, 0, 0, 0],
            loadOp: "clear",
            storeOp: "store",
            view: target.createView(),
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(4);
      pass.end();
      encoder.copyTextureToBuffer(
        { texture: target },
        {
          buffer: readback,
          bytesPerRow: TILE * 16,
          offset: index * frameBytes,
        },
        [TILE, TILE]
      );
      device.queue.submit([encoder.finish()]);
    }
    await readback.mapAsync(MAP_READ);
    const bytes = readback.getMappedRange();
    const frames = lights.map((_, index) => {
      const rgba = new Float32Array(bytes, index * frameBytes, TILE * TILE * 4);
      // The comparison isolates relief before the oak's colour and finish.
      const relief = new Array<number>(TILE * TILE);
      for (let i = 0; i < relief.length; i += 1) {
        relief[i] = (rgba[i * 4] ?? 0) / albedo - (rgba[i * 4 + 3] ?? 0);
      }
      return relief;
    });
    readback.unmap();
    return frames;
  } finally {
    if ("image" in surface) {
      device.destroy();
    }
  }
};
