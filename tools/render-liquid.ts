import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { init } from "vgpu/node";
import {
  liquidArrival,
  POUR_MS,
  pourProgress,
} from "../src/components/lighting/desk-liquid.ts";
import { createLiquidPass } from "../src/components/lighting/desk-liquid-pass.ts";
import { loadShader } from "./shaders.ts";

const { values } = parseArgs({
  options: {
    frame: { type: "string", default: "32" },
    out: { type: "string", default: "test-results/liquid" },
  },
});
const frame = Number(values.frame);
const steps = Math.ceil(POUR_MS * 0.06);
assert(
  Number.isInteger(frame) && frame >= 0 && frame <= steps && values.frame,
  `Expected --frame 0..${steps}`
);

const route = liquidArrival(1280, 720, [
  { cosA: 1, cx: 800, cy: 360, halfH: 90, halfW: 60, radius: 12, sinA: 0 },
]);
const { width, height } = route;
const bytesPerRow = Math.ceil((width * 8) / 256) * 256;

async function simulate(device: GPUDevice, code: string) {
  const pipeline = await device.createComputePipelineAsync({
    compute: {
      entryPoint: "advance",
      module: device.createShaderModule({ code }),
    },
    layout: "auto",
  });
  const pass = createLiquidPass(device, pipeline, true);
  const buffer = device.createBuffer({
    size: height * bytesPerRow,
    usage: 0x09,
  });
  try {
    pass.pour(route);
    for (let i = 0; i <= frame; i += 1) {
      const encoder = device.createCommandEncoder();
      const progress = pourProgress(Math.min(1, i / (POUR_MS * 0.06)));
      const index = pass.advance(encoder, progress, i === 0 ? 0 : 1);
      if (i === frame) {
        encoder.copyTextureToBuffer(
          { texture: pass.fields[index] },
          { buffer, bytesPerRow },
          [width, height]
        );
      }
      // Each step needs its own queue write before dispatch.
      device.queue.submit([encoder.finish()]);
    }
    await buffer.mapAsync(1);
    return new Uint16Array(buffer.getMappedRange().slice(0));
  } finally {
    buffer.destroy();
    pass.destroy();
  }
}

// Float16Array isn't available on the minimum Node release.
function half(bits: number) {
  const sign = bits >= 32_768 ? -1 : 1;
  const exponent = Math.floor(bits / 1024) % 32;
  assert(exponent !== 31, "Non-finite liquid state");
  const fraction = (bits % 1024) / 1024;
  return (
    sign *
    (exponent ? (1 + fraction) * 2 ** (exponent - 15) : fraction * 2 ** -14)
  );
}

function check(field: Uint16Array) {
  const pixels = Buffer.alloc(width * height);
  let peak = 0;
  for (let i = 0; i < pixels.length; i += 1) {
    const offset = Math.floor(i / width) * (bytesPerRow / 2) + (i % width) * 4;
    const arrival = half(field[offset]);
    const velocity = half(field[offset + 1]);
    const h = half(field[offset + 2]);
    const vz = half(field[offset + 3]);
    if (!(frame && route.pixels[i * 4 + 3])) {
      const expected =
        (route.pixels[i * 4] * 256 + route.pixels[i * 4 + 1]) / 65_535;
      assert(Math.abs(arrival - expected) < 0.001, `Wrong arrival at ${i}`);
      assert(
        h === 0 && velocity === 0 && vz === 0,
        `Motion in blocked cell ${i}`
      );
    }
    peak = Math.max(peak, Math.abs(h));
    pixels[i] = Math.min(255, Math.max(0, Math.round(128 + 60 * h)));
  }
  assert(!frame || peak > 0, "No ripple in the active field");
  mkdirSync(values.out, { recursive: true });
  const output = `${values.out}/height-${frame}.pgm`;
  writeFileSync(
    output,
    Buffer.concat([Buffer.from(`P5\n${width} ${height}\n255\n`), pixels])
  );
  console.log(
    `${output}: ${width}x${height}, peak ${peak}, source and production fields identical`
  );
}

const gpu = await init();
try {
  const source = await simulate(gpu.gpu, await loadShader("desk-liquid"));
  const production = await simulate(
    gpu.gpu,
    await loadShader("desk-liquid", true)
  );
  assert.deepEqual(production, source, "Minified liquid field changed");
  check(production);
} finally {
  gpu.dispose();
}
