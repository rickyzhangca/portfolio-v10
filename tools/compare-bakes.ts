/**
 * Blender Cycles vs the app's WebGPU shader, same object, light and camera:
 * the desk laminate under a low point light. Cycles renders the baked
 * normals as real geometry (tools/blender/compare-laminate.py); headless
 * Chromium runs desk-shadow-shader.wgsl itself over the same 512 px tile.
 * A flipped axis, a sign or a wrong scale in the bake's encoding or the
 * shader's decoding shows as a low correlation; the report also gives the
 * error as PSNR over the relief's peak.
 *
 *   node tools/compare-bakes.ts [--oak] [--light x,y,z] [--min-correlation 0.98]
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { prepareRelief, renderChromium } from "./compare-bakes-browser.ts";
import { compareFields } from "./compare-bakes-metrics.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const argument = (flag: string, fallback: string) => {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? (process.argv[index + 1] ?? fallback) : fallback;
};
const light = argument("--light", "-600,256,200").split(",").map(Number);
const minCorrelation = Number(argument("--min-correlation", "0.98"));
const oak = process.argv.includes("--oak");
const out = join(root, "test-results", "compare-bakes");
const { material, path, request } = await prepareRelief(oak, [light]);
mkdirSync(out, { recursive: true });

const blender = spawnSync(
  process.env.BLENDER ?? "blender",
  [
    "-b",
    "--factory-startup",
    "--python",
    join(root, "tools/blender/compare-laminate.py"),
    "--",
    "--out",
    out,
    "--light",
    light.join(","),
    ...(oak ? ["--oak"] : []),
  ],
  { encoding: "utf8" }
);
if (blender.status !== 0) {
  console.error(blender.stdout, blender.stderr);
  throw new Error("Blender failed");
}
const cycles = new Float32Array(
  readFileSync(join(out, "cycles-relief.f32")).buffer.slice(0)
);

const [relief] = await renderChromium(path, request);
const result = compareFields(cycles, relief);
console.log(
  [
    `${material}, light ${light.join(", ")} px`,
    `  relief rms  cycles ${result.rmsA.toFixed(4)}  webgpu ${result.rmsB.toFixed(4)}`,
    `  correlation ${result.correlation.toFixed(4)}  (min ${minCorrelation})`,
    `  rmse ${result.rmse.toFixed(5)}  psnr ${result.psnr.toFixed(1)} dB over the peak`,
  ].join("\n")
);
if (!(result.correlation >= minCorrelation)) {
  process.exitCode = 1;
}
