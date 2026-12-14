export interface LaminateReliefRequest {
  /** The albedo the day output adds light in (LAMINATE_DAY_ALBEDO's red). */
  albedo: number;
  /** Packed surface map, base64. */
  image: string;
  /** Screen px over the tile: x right, y down, z up. */
  light: number[];
  oak: boolean;
  /** STUDIO_RIG_WGSL followed by desk-shadow-shader.wgsl. */
  shader: string;
  totalFloats: number;
}

/**
 * Runs in the page (Playwright serializes it, so it must stay
 * self-contained): draws the desk shadow shader over one laminate tile with
 * no casters, the given lamp and the camera at the tile's origin, and
 * returns the relief it drew per pixel, rows top down.
 */
export const renderLaminateRelief = async ({
  albedo,
  image,
  light,
  oak,
  shader,
  totalFloats,
}: LaminateReliefRequest) => {
  // Constants live in here: Playwright sends only this function's source.
  const TILE = 512;
  // GPUTextureUsage and friends, summed (Biome forbids bitwise or).
  const TEXTURE_SOURCE = 0x04 + 0x02 + 0x10; // binding, copy, attachment
  const TEXTURE_TARGET = 0x10 + 0x01; // RENDER_ATTACHMENT + COPY_SRC
  const UNIFORM_BUFFER = 0x40 + 0x08; // UNIFORM + COPY_DST
  const READ_BUFFER = 0x08 + 0x01; // COPY_DST + MAP_READ
  const MAP_READ = 0x01; // GPUMapMode.READ
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) {
    throw new Error("No WebGPU adapter");
  }
  const device = await adapter.requestDevice();
  const bytes = Uint8Array.from(atob(image), (char) => char.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes]), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const laminate = device.createTexture({
    format: "rgba8unorm",
    size: [bitmap.width, bitmap.height],
    usage: TEXTURE_SOURCE,
  });
  device.queue.copyExternalImageToTexture(
    { source: bitmap },
    { texture: laminate, premultipliedAlpha: true },
    [bitmap.width, bitmap.height]
  );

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
  globals.set([
    TILE,
    TILE,
    0,
    1,
    light[0] ?? 0,
    light[1] ?? 0,
    light[2] ?? 0,
    1,
  ]);
  globals.set([0, 0, 1, 1], 12);
  // Match the Cycles crop at one screen pixel per source texel.
  globals[23] = oak ? bitmap.width : 0;
  const buffer = device.createBuffer({
    size: globals.byteLength,
    usage: UNIFORM_BUFFER,
  });
  device.queue.writeBuffer(buffer, 0, globals);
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
  const readback = device.createBuffer({
    size: TILE * TILE * 16,
    usage: READ_BUFFER,
  });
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
    { buffer: readback, bytesPerRow: TILE * 16 },
    [TILE, TILE]
  );
  device.queue.submit([encoder.finish()]);
  await readback.mapAsync(MAP_READ);
  const rgba = new Float32Array(readback.getMappedRange());
  // The comparison isolates relief before the oak's colour and finish.
  const relief = new Array<number>(TILE * TILE);
  for (let i = 0; i < relief.length; i += 1) {
    relief[i] = (rgba[i * 4] ?? 0) / albedo - (rgba[i * 4 + 3] ?? 0);
  }
  readback.unmap();
  device.destroy();
  return relief;
};
