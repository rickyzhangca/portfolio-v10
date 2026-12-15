import { expect } from "@playwright/test";
import { FRAME } from "../src/components/moss-world/moss-shaders";
import { test, waitForCanvasEntrance } from "./fixtures";

interface MossTargets {
  ascii: number;
  cells: number[];
  clearAirDraws: number;
  cloudWidths: number[];
  frost: number;
  scenes: number[];
  sunlight: number;
  usedGrid: boolean;
}

declare global {
  interface Window {
    __mossTargets: MossTargets;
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

test("oak continues past the paused viewport on both legs of a flight", async ({
  page,
}) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
  await page.getByRole("button", { name: "Open playground" }).click();
  await page.getByRole("radio", { name: "Variants" }).click();
  await page.getByRole("checkbox", { name: "Apple Store" }).click();
  const desk = page.locator('[data-desk-background="white-oak"]');
  await expect(desk).toBeAttached();
  await page.getByRole("button", { name: "Close playground" }).click();
  const flight = page.locator("[data-oak-flight]");
  const checkExtension = async () => {
    await expect(flight).toHaveCount(1);
    expect(
      await flight.evaluate((el) => {
        const host = el.parentElement;
        return (
          el instanceof HTMLCanvasElement &&
          host &&
          el.clientWidth >= host.clientWidth * 4 &&
          el.clientHeight >= host.clientHeight * 4 &&
          Math.abs(el.offsetLeft * 2 + el.clientWidth - host.clientWidth) <=
            1 &&
          Math.abs(el.offsetTop * 2 + el.clientHeight - host.clientHeight) <=
            1 &&
          el.previousElementSibling === null
        );
      })
    ).toBe(true);
    await expect(flight).toHaveCount(0, { timeout: 10_000 });
  };
  await expect(flight).toHaveCount(0);
  await page
    .getByRole("button", { name: "Toggle fun projects" })
    .press("Enter");
  await checkExtension();
  await page.keyboard.press("Escape");
  await checkExtension();
  await expect(desk).toBeVisible();
});

test("Moss changes only cloud resolution in flight and skips the clear-air march", async ({
  page,
}) => {
  await page.addInitScript((offsets) => {
    window.__mossTargets = {
      ascii: 0,
      cells: [],
      clearAirDraws: 0,
      cloudWidths: [],
      frost: 0,
      scenes: [],
      sunlight: 0,
      usedGrid: false,
    };
    if (typeof GPUDevice === "undefined") {
      return;
    }
    const { createTexture } = GPUDevice.prototype;
    GPUDevice.prototype.createTexture = function (descriptor) {
      const texture = createTexture.call(this, descriptor);
      const targets = window.__mossTargets;
      if (texture.label === "Moss cloud color") {
        targets.cloudWidths.push(texture.width);
      } else if (texture.label === "Moss ASCII cells") {
        targets.cells = [texture.width, texture.height];
      } else if (texture.label === "Moss scene") {
        targets.scenes.push(texture.width, texture.height);
      } else {
        let key: "ascii" | "frost" | "sunlight" | undefined;
        if (texture.label === "Moss ASCII flow") {
          key = "ascii";
        } else if (texture.label.startsWith("Moss frost")) {
          key = "frost";
        } else if (texture.label === "Moss sunlight") {
          key = "sunlight";
        }
        if (key) {
          targets[key] += 1;
          const destroy = texture.destroy.bind(texture);
          texture.destroy = () => {
            targets[key] -= 1;
            destroy();
          };
        }
      }
      return texture;
    };
    const { writeBuffer } = GPUQueue.prototype;
    GPUQueue.prototype.writeBuffer = function (buffer, offset, data, ...args) {
      if (buffer.label === "Moss frame" && data instanceof Float32Array) {
        const sky = data[offsets.transition];
        if (sky === 0) {
          window.__mossTargets.clearAirDraws += 1;
        } else if (sky < 0.5 && data[offsets.cloudFlags] === 1) {
          window.__mossTargets.usedGrid = true;
        }
      }
      return writeBuffer.call(this, buffer, offset, data, ...args);
    };
    const { getMappedRange } = GPUBuffer.prototype;
    GPUBuffer.prototype.getMappedRange = function (...args) {
      if (this.label === "Moss cloud timing readback") {
        return new BigUint64Array([0n, 12_000_000n]).buffer;
      }
      return getMappedRange.apply(this, args);
    };
  }, FRAME);
  await page.goto("/?moss-quality=adaptive");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.evaluate(async () =>
      (await navigator.gpu?.requestAdapter())?.features.has("timestamp-query")
    )),
    "WebGPU timestamp queries unavailable"
  );
  await page
    .getByRole("button", { name: "Toggle fun projects" })
    .press("Enter");
  const moss = page.getByRole("dialog", { name: "Moss World" });
  await expect(moss).toBeVisible();
  const targets = () => page.evaluate(() => window.__mossTargets);
  const fixed = {
    cells: [288, 129],
    clearAirDraws: 0,
    scenes: [2880, 1800],
    usedGrid: true,
  };
  await expect.poll(targets, { timeout: 15_000 }).toEqual({
    ...fixed,
    ascii: 1,
    cloudWidths: [648, 1224, 1008],
    // The dock's and Close's glass blur what they bend: half + two quarters.
    frost: 3,
    sunlight: 1,
  });
  await page.keyboard.press("m");
  await expect.poll(async () => (await targets()).ascii).toBe(0);
  await page.keyboard.press("m");
  await expect.poll(async () => (await targets()).ascii).toBe(1);
  await page.keyboard.press("Escape");
  await expect(moss).toHaveCount(0, { timeout: 10_000 });
  expect(await targets()).toEqual({
    ...fixed,
    ascii: 0,
    cloudWidths: [648, 1224, 1008, 648],
    frost: 0,
    sunlight: 0,
  });
});
