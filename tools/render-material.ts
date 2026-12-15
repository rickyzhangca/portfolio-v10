/**
 * node tools/render-material.ts [--oak] [--light x,y,z] [--out dir]
 * Run the same production relief pass in Dawn and Chromium. Compare floats
 * before writing previews so a small mismatch never disappears in encoding.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { init } from "vgpu/node";
import { prepareRelief, renderChromium } from "./compare-bakes-browser.ts";
import { compareFields } from "./compare-bakes-metrics.ts";
import { renderLaminateRelief } from "./compare-bakes-page.ts";
import { loadShader } from "./shaders.ts";

const PAM_SIZE = /WIDTH (\d+)\nHEIGHT (\d+)/u;
const SWEEP = [
  [-600, 256, 200],
  [256, -600, 200],
  [1112, 256, 200],
  [256, 1112, 200],
];
const argument = (flag: string, fallback: string) => {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? (process.argv[index + 1] ?? fallback) : fallback;
};

// PAM keeps the packed roughness channel.
const decode = (path: string) => {
  const pam = execFileSync("dwebp", [path, "-quiet", "-pam", "-o", "-"], {
    maxBuffer: 64 * 1024 * 1024,
  });
  const marker = "ENDHDR\n";
  const end = pam.indexOf(marker);
  const header = pam.toString("ascii", 0, end);
  const size = header.match(PAM_SIZE);
  const width = Number(size?.[1]);
  const height = Number(size?.[2]);
  const pixels = pam.subarray(end + marker.length);
  if (end < 0 || pixels.length !== width * height * 4) {
    throw new Error(`Expected RGBA PAM for ${path}`);
  }
  // Match copyExternalImageToTexture's premultipliedAlpha: true. oakMap
  // divides by alpha after sampling; writeTexture takes raw bytes.
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    for (let channel = i; channel < i + 3; channel += 1) {
      pixels[channel] = Math.round(pixels[channel] * alpha);
    }
  }
  return { width, height, pixels };
};

const writePreview = (path: string, frame: Float32Array) => {
  const side = Math.sqrt(frame.length);
  const rgb = Buffer.alloc(frame.length * 3);
  // Map the shader's signed relief range [-0.2,0.2] to black through white.
  for (const [index, value] of frame.entries()) {
    const grey = Math.round(Math.min(1, Math.max(0, 0.5 + value * 2.5)) * 255);
    rgb.fill(grey, index * 3, index * 3 + 3);
  }
  execFileSync("cwebp", ["-quiet", "-lossless", "-o", path, "--", "-"], {
    input: Buffer.concat([Buffer.from(`P6\n${side} ${side}\n255\n`), rgb]),
  });
};

const light = argument("--light", "");
const lights = light ? [light.split(",").map(Number)] : SWEEP;
const out = argument("--out", "test-results/material");
const minCorrelation = Number(argument("--min-correlation", "0.999"));
const maxRmse = Number(argument("--max-rmse", "0.00001"));
const {
  material,
  path: stock,
  request,
} = await prepareRelief(process.argv.includes("--oak"), lights);
const surface = decode(stock);
const shader = await loadShader("desk-shadow-shader", true);
const gpu = await init();
const frames = await renderLaminateRelief({
  ...request,
  shader,
  surface: { ...surface, device: gpu.gpu },
}).finally(() => gpu.dispose());
const reference = await renderChromium(stock, request);
mkdirSync(out, { recursive: true });
console.log(`${material}, Node (${gpu.adapter.name}) vs Chromium`);
for (const [index, position] of lights.entries()) {
  const frame = Float32Array.from(frames[index]);
  const result = compareFields(reference[index], frame);
  const preview = join(out, `${material}-${position.join("_")}.webp`);
  writePreview(preview, frame);
  const passed = result.correlation >= minCorrelation && result.rmse <= maxRmse;
  console.log(
    `${passed ? "PASS" : "FAIL"} light ${position.join(",")} px  correlation ${result.correlation.toFixed(6)}  rmse ${result.rmse.toExponential(3)}  psnr ${result.psnr.toFixed(1)} dB  ${preview}`
  );
  if (!passed) {
    process.exitCode = 1;
  }
}
