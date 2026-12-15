import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { TOTAL_FLOATS } from "../src/components/lighting/desk-shadow-plane-entrance.ts";
import {
  type LaminateReliefRequest,
  renderLaminateRelief,
} from "./compare-bakes-page.ts";
import { loadShader } from "./shaders.ts";

const PAGE = "https://compare-bakes.test/";
const ALBEDO = /LAMINATE_DAY_ALBEDO = vec3f\(([\d.]+)/u;
const root = fileURLToPath(new URL("..", import.meta.url));

export const prepareRelief = async (oak: boolean, lights: number[][]) => {
  const material = oak ? "white-oak" : "desk-laminate";
  const path = join(root, `src/assets/desk/${material}.webp`);
  const shader = await loadShader("desk-shadow-shader");
  const albedo = Number(shader.match(ALBEDO)?.[1]);
  if (!(albedo > 0)) {
    throw new Error("Could not read desk albedo");
  }
  if (
    lights.some((light) => light.length !== 3 || !light.every(Number.isFinite))
  ) {
    throw new Error("Expected --light x,y,z");
  }
  return {
    material,
    path,
    request: { albedo, lights, oak, shader, totalFloats: TOTAL_FLOATS },
  };
};

export const renderChromium = async (
  path: string,
  request: LaminateReliefRequest
) => {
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
    const frames = await page.evaluate(renderLaminateRelief, {
      ...request,
      surface: { image: readFileSync(path).toString("base64") },
    });
    return frames.map((frame) => Float32Array.from(frame));
  } finally {
    await browser.close();
  }
};
