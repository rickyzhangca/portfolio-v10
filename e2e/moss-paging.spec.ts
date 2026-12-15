import { expect } from "@playwright/test";
import { FRAME } from "../src/components/moss-world/moss-shaders";
import { test, waitForCanvasEntrance } from "./fixtures";

const GPU_ERROR = /Moss World|WebGPU|GPUValidationError|GPUTexture/u;

declare global {
  interface Window {
    __mossPaging: {
      copies: number;
      decodeInputs: string[];
      mix: number;
      movingFrames: number;
    };
    __mossPasses: { clouds: number; scenes: number };
  }
}

test.use({
  channel: "chromium",
  deviceScaleFactor: 2,
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
  viewport: { height: 900, width: 1440 },
});

test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "requires desktop WebGPU"
);

test("reduced motion presents video over a cached sky until zoom changes", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    window.__mossPasses = { clouds: 0, scenes: 0 };
    if (typeof GPUTexture === "undefined") {
      return;
    }
    const labels = new WeakMap<GPUTextureView, string>();
    const { createView } = GPUTexture.prototype;
    GPUTexture.prototype.createView = function (descriptor) {
      const view = createView.call(this, descriptor);
      labels.set(view, this.label);
      return view;
    };
    const { beginRenderPass } = GPUCommandEncoder.prototype;
    GPUCommandEncoder.prototype.beginRenderPass = function (descriptor) {
      const [first] = descriptor.colorAttachments;
      const label =
        first?.view instanceof GPUTextureView && labels.get(first.view);
      if (label === "Moss cloud color") {
        window.__mossPasses.clouds += 1;
      } else if (label === "Moss scene") {
        window.__mossPasses.scenes += 1;
      }
      return beginRenderPass.call(this, descriptor);
    };
  });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.evaluate(async () => await navigator.gpu?.requestAdapter())),
    "WebGPU unavailable"
  );
  await page
    .getByRole("button", { name: "Toggle fun projects" })
    .press("Enter");
  const probe = () => page.evaluate(() => window.__mossPasses);
  await expect.poll(async () => (await probe()).clouds).toBeGreaterThan(0);
  await page
    .getByRole("button", { exact: true, name: "Slides" })
    .press("Enter");
  const before = await probe();
  await expect
    .poll(async () => (await probe()).scenes)
    .toBeGreaterThan(before.scenes + 10);
  expect((await probe()).clouds).toBe(before.clouds);
  await page.keyboard.press("+");
  await expect
    .poll(async () => (await probe()).clouds)
    .toBeGreaterThan(before.clouds);
});

test("Moss decodes cold screenshots asynchronously and reuses the outgoing GPU texture", async ({
  page,
}) => {
  test.skip(Boolean(process.env.PW_DEV), "Measures production media loading");
  await page.addInitScript((offsets) => {
    window.__mossPaging = {
      copies: 0,
      decodeInputs: [],
      mix: 1,
      movingFrames: 0,
    };
    if (typeof GPUQueue === "undefined") {
      return;
    }
    window.createImageBitmap = new Proxy(window.createImageBitmap, {
      apply(target, receiver, args) {
        if (args[0] instanceof Blob || args[0] instanceof HTMLImageElement) {
          window.__mossPaging.decodeInputs.push(
            args[0] instanceof Blob ? "blob" : "image"
          );
        }
        return Reflect.apply(target, receiver, args);
      },
    });
    const { copyExternalImageToTexture, writeBuffer } = GPUQueue.prototype;
    GPUQueue.prototype.copyExternalImageToTexture = function (...args) {
      if (args[1].texture.label === "Moss project media") {
        window.__mossPaging.copies += 1;
      }
      return Reflect.apply(copyExternalImageToTexture, this, args);
    };
    GPUQueue.prototype.writeBuffer = function (buffer, offset, data, ...rest) {
      if (buffer.label === "Moss frame" && data instanceof Float32Array) {
        const probe = window.__mossPaging;
        probe.mix = data[offsets.screenFlags + 2];
        if (probe.mix > 0 && probe.mix < 1) {
          probe.movingFrames += 1;
        }
      }
      return writeBuffer.call(this, buffer, offset, data, ...rest);
    };
  }, FRAME);
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      (message.type() === "error" || message.type() === "warning") &&
      GPU_ERROR.test(message.text())
    ) {
      errors.push(message.text());
    }
  });
  test.skip(
    !(await page.evaluate(async () => await navigator.gpu?.requestAdapter())),
    "WebGPU unavailable"
  );
  await page
    .getByRole("button", { name: "Toggle fun projects" })
    .press("Enter");
  const moss = page.getByRole("dialog", { name: "Moss World" });
  await expect(moss.locator("[data-moss-hud]")).not.toHaveAttribute("inert");
  const probe = () => page.evaluate(() => window.__mossPaging);
  await expect.poll(async () => (await probe()).copies).toBe(1);
  await page.evaluate(() => {
    window.__mossPaging.decodeInputs = [];
  });
  // Jump past both idle-prefetched neighbours without hovering a dock icon.
  const step = async (key: string, uploads: number) => {
    const before = await probe();
    await page.keyboard.press(key);
    await expect
      .poll(async () => (await probe()).movingFrames)
      .toBeGreaterThan(before.movingFrames);
    await expect.poll(async () => (await probe()).mix).toBe(1);
    expect((await probe()).copies - before.copies).toBe(uploads);
  };
  await step("5", 1);
  await step("1", 0);
  await step("5", 0);
  await step("6", 1);
  const { decodeInputs } = await probe();
  expect(decodeInputs.length).toBeGreaterThan(0);
  expect(decodeInputs.every((input) => input === "blob")).toBe(true);
  await page.keyboard.press("Escape");
  await expect(moss).toHaveCount(0, { timeout: 10_000 });
  expect(errors).toEqual([]);
});
