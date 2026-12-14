import { expect } from "@playwright/test";
import { FRAME } from "../src/components/moss-world/moss-shaders";
import { test, waitForCanvasEntrance } from "./fixtures";

test.use({
  channel: "chromium",
  deviceScaleFactor: 2,
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
  viewport: { height: 900, width: 1440 },
});

test("probe Moss paging", async ({ page }) => {
  await page.addInitScript((offsets) => {
    const probe = {
      copies: [] as { ms: number; t: number; width: number }[],
      frames: [] as { mix: number; t: number }[],
      raf: [] as number[],
    };
    Object.assign(window, { mossProbe: probe });
    const { copyExternalImageToTexture, writeBuffer } = GPUQueue.prototype;
    GPUQueue.prototype.copyExternalImageToTexture = function (...args) {
      const start = performance.now();
      const result = copyExternalImageToTexture.apply(this, args);
      probe.copies.push({
        ms: performance.now() - start,
        t: start,
        width: args[1].texture.width,
      });
      return result;
    };
    GPUQueue.prototype.writeBuffer = function (buffer, offset, data, ...rest) {
      if (buffer.label === "Moss frame" && data instanceof Float32Array) {
        probe.frames.push({
          mix: data[offsets.screenFlags + 2],
          t: performance.now(),
        });
      }
      return writeBuffer.call(this, buffer, offset, data, ...rest);
    };
    const sample = (now: number) => {
      probe.raf.push(now);
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, FRAME);
  await page.goto("/");
  await waitForCanvasEntrance(page);
  await page.getByRole("button", { name: "Toggle fun projects" }).press("Enter");
  const moss = page.getByRole("dialog", { name: "Moss World" });
  await expect(moss.getByRole("heading", { name: "FPSR", exact: true })).toBeVisible();
  await page.waitForTimeout(1000);
  for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft", "ArrowRight"]) {
    const start = await page.evaluate(() => performance.now());
    await page.keyboard.press(key);
    await page.waitForTimeout(1000);
    console.log(JSON.stringify(await page.evaluate((since) => {
      const p = (window as unknown as { mossProbe: {
        copies: { ms: number; t: number; width: number }[];
        frames: { mix: number; t: number }[]; raf: number[];
      } }).mossProbe;
      const frames = p.frames.filter((f) => f.t > since && f.mix > 0 && f.mix < 1);
      const raf = p.raf.filter((t) => t > since);
      return {
        copies: p.copies.filter((c) => c.t > since),
        first: frames[0],
        frames: frames.length,
        maxFrameGap: Math.max(...frames.slice(1).map((f, i) => f.t - frames[i].t)),
        maxRafGap: Math.max(...raf.slice(1).map((t, i) => t - raf[i])),
      };
    }, start)));
  }
});
