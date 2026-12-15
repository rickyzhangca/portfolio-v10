import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

const DESK_RENDERER = /\/assets\/(?:badge|car|id1)-renderer-.*\.js$/u;
const LAMP_MODULE = /\/assets\/lamp-desk-.*\.js$/u;
const CAR_PRT = /\/assets\/delorean-prt-.*\.avif$/u;
const ID_PRT = /\/assets\/id1-prt-.*\.webp$/u;

test.use({
  channel: "chromium",
  colorScheme: "dark",
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
});

test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "desktop WebGPU startup"
);

test("a cold GPU lights the desk before the wave", async ({ page }) => {
  const rendererRequests: string[] = [];
  page.on("request", (request) => {
    if (DESK_RENDERER.test(request.url())) {
      rendererRequests.push(request.url());
    }
  });
  await page.addInitScript(() => {
    const { gpu } = navigator;
    const request = gpu.requestAdapter.bind(gpu);
    gpu.requestAdapter = async (options) => {
      await new Promise((resolve) => setTimeout(resolve, 1800));
      return request(options);
    };
    new MutationObserver((records, observer) => {
      if (records.some(({ oldValue }) => oldValue === "waiting")) {
        const glass = document.querySelector(
          '[data-card-stack-id="github-stack"] canvas[data-folder-lighting]'
        );
        performance.mark("first-wave", {
          detail: {
            mode: document.documentElement.dataset.lighting ?? "off",
            opacity: glass && getComputedStyle(glass).opacity,
          },
        });
        observer.disconnect();
      }
    }).observe(document, {
      attributeFilter: ["data-entrance"],
      attributeOldValue: true,
      subtree: true,
    });
  });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const firstWave = await page.evaluate(() => {
    const [mark] = performance.getEntriesByName("first-wave");
    return mark instanceof PerformanceMark ? mark.detail : null;
  });
  expect(firstWave).toEqual({ mode: "nocturne", opacity: "1" });
  expect(rendererRequests).toEqual([]);
});

test("same-size sleeves share one frost gap while their cards move", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const entries = new WeakMap<GPURenderPipeline, string>();
    const { createRenderPipelineAsync } = GPUDevice.prototype;
    GPUDevice.prototype.createRenderPipelineAsync = async function (
      descriptor
    ) {
      const pipeline = await createRenderPipelineAsync.call(this, descriptor);
      const name = descriptor.fragment?.entryPoint;
      const sleeve = descriptor.fragment?.constants?.TRANSMISSIVE;
      if (sleeve !== undefined) {
        performance.mark(sleeve ? "sleeve-pipeline" : "folio-pipeline");
      }
      if (name === "fsFrostGap" || name === "fsCompositeInner") {
        entries.set(pipeline, name);
      }
      return pipeline;
    };
    const { setPipeline } = GPURenderPassEncoder.prototype;
    GPURenderPassEncoder.prototype.setPipeline = function (pipeline) {
      const name = entries.get(pipeline);
      if (name) {
        performance.mark(name);
      }
      setPipeline.call(this, pipeline);
    };
  });
  const count = (name: string) =>
    page.evaluate((key) => performance.getEntriesByName(key).length, name);
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const initial = await count("fsCompositeInner");
  expect(initial).toBeGreaterThan(1);
  expect(await count("fsFrostGap")).toBe(1);
  expect(await count("sleeve-pipeline")).toBe(1);
  expect(await count("folio-pipeline")).toBe(0);
  await page.getByRole("button", { name: "Toggle GitHub" }).press("Enter");
  await expect
    .poll(() => count("fsCompositeInner"))
    .toBeGreaterThan(initial + 2);
  expect(await count("fsFrostGap")).toBe(1);
});

test("a stalled device falls back before showing the desk", async ({
  page,
}) => {
  await page.addInitScript(() => {
    GPUAdapter.prototype.requestDevice = () => new Promise(() => undefined);
  });
  await page.goto("/");
  const room = page.locator("[data-lamp-room]");
  await expect(room).toBeAttached();
  await expect(page.locator('[data-entrance="waiting"]')).toBeAttached();
  await waitForCanvasEntrance(page);
  await expect(room).not.toBeAttached();
  await expect(page.locator("html")).toHaveAttribute("data-lighting", "off");
  await expect(page.getByRole("note")).toHaveText(
    "You are viewing a simplified version"
  );
});

test("visible textures start before the lamp module arrives and share DOM image requests", async ({
  page,
}) => {
  test.skip(Boolean(process.env.PW_DEV), "Checks production assets");
  await page.setViewportSize({ width: 1440, height: 1450 });
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  let release: (() => void) | undefined;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(LAMP_MODULE, async (route) => {
    await blocked;
    await route.continue();
  });
  try {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect
      .poll(() =>
        [LAMP_MODULE, CAR_PRT, ID_PRT].every((pattern) =>
          urls.some((url) => pattern.test(url))
        )
      )
      .toBe(true);
    await expect(page.locator('[data-entrance="waiting"]')).toBeAttached();
  } finally {
    release?.();
  }
  await waitForCanvasEntrance(page);
  await expect(page.locator("html")).toHaveAttribute(
    "data-lighting",
    "nocturne"
  );
  for (const pattern of [CAR_PRT, ID_PRT]) {
    expect(urls.filter((url) => pattern.test(url))).toHaveLength(1);
  }
});

test("a car below the fold warms after the first wave starts", async ({
  page,
}) => {
  test.skip(Boolean(process.env.PW_DEV), "Checks production assets");
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (document.querySelector('[data-entrance="playing"]')) {
        performance.mark("wave-start");
        observer.disconnect();
      }
    }).observe(document, {
      attributeFilter: ["data-entrance"],
      subtree: true,
    });
  });
  const car = page.waitForRequest(CAR_PRT);
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const url = (await car).url();
  await expect
    .poll(() =>
      page.evaluate((src) => {
        const [wave] = performance.getEntriesByName("wave-start");
        const [request] = performance.getEntriesByName(src, "resource");
        return Boolean(wave && request && request.startTime >= wave.startTime);
      }, url)
    )
    .toBe(true);
});
