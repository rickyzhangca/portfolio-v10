import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

// desk-shadow-plane-entrance: six header vec4s, four per caster.
const HEADER_FLOATS = 24;
const CASTER_FLOATS = 16;
const TOTAL_FLOATS = HEADER_FLOATS + 64 * CASTER_FLOATS;

test.use({
  channel: "chromium",
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
});

test("About and its desk shadow move together as Resume opens", async ({
  browserName,
  isMobile,
  page,
}) => {
  test.skip(browserName !== "chromium" || isMobile, "Desktop WebGPU");
  await page.goto("/");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.locator("html[data-lighting=lamp]").count()),
    "WebGPU unavailable"
  );
  const frames = await page.evaluate(
    async ({ header, stride, total }) => {
      const about = document.querySelector(
        '[data-card-item-id="about-item"] [data-paper-frame]'
      );
      const resume = document.querySelector<HTMLElement>(
        '[aria-label="Open resume"]'
      );
      if (!(about && resume)) {
        throw new Error("Missing document cards");
      }
      const start = about.getBoundingClientRect().left;
      const samples: {
        dx: number;
        error: number;
        open: boolean;
        opaque: boolean;
      }[] = [];
      const { writeBuffer } = GPUQueue.prototype;
      GPUQueue.prototype.writeBuffer = function (
        buffer,
        offset,
        data,
        ...rest
      ) {
        if (buffer.size === total * 4 && data instanceof ArrayBuffer) {
          const floats = new Float32Array(data);
          const box = about.getBoundingClientRect();
          const dx = box.left - start;
          if (dx > 0 && box.right < innerWidth) {
            let error = Number.POSITIVE_INFINITY;
            for (let i = 0; i < floats[2]; i += 1) {
              const base = header + i * stride;
              error = Math.min(
                error,
                Math.hypot(
                  floats[base] - box.left - box.width / 2,
                  floats[base + 1] - box.top - box.height / 2
                )
              );
            }
            let opaque = true;
            for (
              let node = about.parentElement;
              node;
              node = node.parentElement
            ) {
              if (getComputedStyle(node).opacity !== "1") {
                opaque = false;
              }
              if (node.classList.contains("canvas-entrance-item")) {
                break;
              }
            }
            samples.push({
              dx,
              error,
              opaque,
              open: !!document.querySelector('[role="dialog"]'),
            });
          }
        }
        return writeBuffer.call(this, buffer, offset, data, ...rest);
      };
      resume.click();
      await new Promise((resolve) => setTimeout(resolve, 500));
      GPUQueue.prototype.writeBuffer = writeBuffer;
      return samples;
    },
    { header: HEADER_FLOATS, stride: CASTER_FLOATS, total: TOTAL_FLOATS }
  );
  expect(frames.length).toBeGreaterThan(2);
  expect(frames.some((frame) => frame.open)).toBe(true);
  for (const [index, frame] of frames.entries()) {
    expect(frame.error).toBeLessThan(1);
    expect(frame.opaque).toBe(true);
    if (index) {
      expect(frame.dx).toBeGreaterThanOrEqual(frames[index - 1].dx);
    }
  }
});
