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
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { OAK_COORDINATES } from "../src/components/lighting/oak-coordinates.ts";
import { STUDIO_RIG_WGSL } from "../src/components/lighting/studio-rig-wgsl.ts";
import { readConstant } from "./check-bakes.ts";
import { compareFields } from "./compare-bakes-metrics.ts";
import { renderLaminateRelief } from "./compare-bakes-page.ts";

const PAGE = "https://compare-bakes.test/";
const ALBEDO = /LAMINATE_DAY_ALBEDO = vec3f\(([\d.]+)/u;
const root = fileURLToPath(new URL("..", import.meta.url));
const argument = (flag: string, fallback: string) => {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? (process.argv[index + 1] ?? fallback) : fallback;
};
const light = argument("--light", "-600,256,200").split(",").map(Number);
const minCorrelation = Number(argument("--min-correlation", "0.98"));
const oak = process.argv.includes("--oak");
const out = join(tmpdir(), "compare-bakes");
// The plane's uniform size, read from its source (that module needs the DOM).
const layout = readFileSync(
  join(root, "src/components/lighting/desk-shadow-plane-entrance.ts"),
  "utf8"
);
const floats = (name: string) => readConstant(layout, name) ?? Number.NaN;
const TOTAL_FLOATS =
  floats("HEADER_FLOATS") + floats("MAX_CASTERS") * floats("CASTER_FLOATS");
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

const browser = await chromium.launch({
  args: ["--enable-unsafe-webgpu", "--enable-gpu", "--ignore-gpu-blocklist"],
});
try {
  const page = await browser.newPage();
  // WebGPU needs a secure context: an https page served from here.
  await page.route(PAGE, (route) =>
    route.fulfill({
      body: "<!doctype html><title>compare</title>",
      contentType: "text/html",
    })
  );
  await page.goto(PAGE);
  const material = oak ? "white-oak" : "desk-laminate";
  const image = readFileSync(join(root, `src/assets/desk/${material}.webp`));
  const shaderSource = readFileSync(
    join(root, "src/components/lighting/desk-shadow-shader.wgsl"),
    "utf8"
  );
  const relief = await page.evaluate(renderLaminateRelief, {
    albedo: Number(shaderSource.match(ALBEDO)?.[1] ?? Number.NaN),
    image: image.toString("base64"),
    light,
    oak,
    shader: `${STUDIO_RIG_WGSL}\n${OAK_COORDINATES}\n${shaderSource}`,
    totalFloats: TOTAL_FLOATS,
  });
  const result = compareFields(cycles, Float32Array.from(relief));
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
} finally {
  await browser.close();
}
