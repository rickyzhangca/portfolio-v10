// Run after pnpm build: node perf/gpu-profile.ts (BENCH_WIDTH/HEIGHT/DPR/PORT).
// Instrumented pass times are not comparable to uninstrumented benchmark FPS.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { waitForCanvasEntrance } from "../e2e/fixtures.ts";
import { installProfile, type ProfileWindow } from "./gpu-profile-hooks.ts";
import { trackPipelines } from "./gpu-profile-pipelines.ts";
import { createTimer, type PassSample } from "./gpu-profile-timestamps.ts";
import {
  DPR,
  HEIGHT,
  ORIGIN,
  percentile,
  startPreview,
  WIDTH,
  waitForServer,
} from "./lamp-gpu-bench-support.ts";

const frames = 100;
const output = "perf/results/gpu-profile-latest.json";
const round = (ms: number) => Number(ms.toFixed(4));

function totals(samples: PassSample[]) {
  const ms = samples.flatMap(({ gpuNs }) =>
    gpuNs === undefined ? [] : [gpuNs / 1_000_000]
  );
  const total = ms.reduce((sum, value) => sum + value, 0);
  return {
    dispatches: samples.reduce((sum, pass) => sum + pass.dispatches, 0),
    draws: samples.reduce((sum, pass) => sum + pass.draws, 0),
    gpuMs: ms.length
      ? {
          mean: round(total / ms.length),
          p95: round(percentile(ms, 95)),
          sum: round(total),
        }
      : null,
    passes: samples.length,
    timed: ms.length,
  };
}

type Phase = Awaited<
  ReturnType<ProfileWindow["deskProfile"]["finish"]>
>["startup"];

function summarize({ passes, ...resources }: Phase) {
  const groups = new Map<string, PassSample[]>();
  for (const pass of passes) {
    const key = `${pass.kind}: ${pass.name}`;
    const samples = groups.get(key) ?? [];
    samples.push(pass);
    groups.set(key, samples);
  }
  const byPass = Array.from(groups, ([name, samples]) => ({
    name,
    ...totals(samples),
  })).sort((a, b) => (b.gpuMs?.sum ?? 0) - (a.gpuMs?.sum ?? 0));
  return { ...resources, ...totals(passes), byPass };
}

const server = startPreview();
try {
  await waitForServer(ORIGIN);
  const browser = await chromium.launch({
    args: [
      "--enable-unsafe-webgpu",
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      "--disable-frame-rate-limit",
      "--disable-gpu-vsync",
      ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
    ],
    headless: true,
  });
  try {
    const viewport = { height: HEIGHT, width: WIDTH };
    const page = await browser.newPage({ deviceScaleFactor: DPR, viewport });
    await page.addInitScript({
      content: `window.deskProfile = (${installProfile})(${createTimer}, ${trackPipelines});`,
    });
    await page.goto(`${ORIGIN}/`, { waitUntil: "networkidle" });
    await waitForCanvasEntrance(page);
    const result = await page.evaluate(async (count) => {
      const profile = (window as Window & typeof globalThis & ProfileWindow)
        .deskProfile;
      const frame = () =>
        new Promise<number>((done) => requestAnimationFrame(done));
      await frame();
      profile.beginSweep();
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 4;
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            clientX: innerWidth * (0.5 + Math.cos(angle) * 0.34),
            clientY: innerHeight * (0.48 + Math.sin(angle) * 0.32),
          })
        );
        // biome-ignore lint/performance/noAwaitInLoops: one pointer sample per animation frame
        await frame();
      }
      return profile.finish();
    }, frames);
    const report = {
      chromium: browser.version(),
      dpr: DPR,
      errors: result.errors,
      pipelineCount: result.creations.length,
      pipelines: result.creations.map(({ wallMs, ...rest }) => ({
        ...rest,
        wallMs: wallMs === undefined ? null : round(wallMs),
      })),
      startup: summarize(result.startup),
      sweep: { frames, ...summarize(result.sweep) },
      timestamp: new Date().toISOString(),
      timestampQuery: result.timestampQuery,
      viewport,
    };
    mkdirSync("perf/results", { recursive: true });
    writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
    console.log(
      `WebGPU timestamp-query: ${report.timestampQuery.join(", ")}. ${report.sweep.timed}/${report.sweep.passes} sweep passes timed. ${output}`
    );
    if (report.errors.length || !report.sweep.passes) {
      console.warn(report.errors[0] ?? "No WebGPU sweep passes recorded.");
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill("SIGTERM");
}
