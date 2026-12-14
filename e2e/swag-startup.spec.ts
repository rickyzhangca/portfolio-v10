import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

const ATLAS = /\/assets\/bag-atlas-.*\.webp$/u;
const RETINA = /\/assets\/bag-atlas-2x-.*\.webp$/u;
const ORIGINAL = /\/assets\/\d+-.*\.webp$/u;
const BAG =
  /\/assets\/(?:bag-atlas|bag-wrinkles|bag-process|swag-bag-controller)-/u;

test.use({
  channel: "chromium",
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
});
test.skip(Boolean(process.env.PW_DEV), "Measures emitted production assets");
test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "Desktop bag"
);

test("the visible bag uses one atlas and warms only the first row on intent", async ({
  page,
}) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await page.goto("/");
  await waitForCanvasEntrance(page);
  await expect(page.locator("[data-swag-bag]")).toHaveAttribute(
    "data-swag-bag",
    "ready"
  );
  expect(urls.filter((url) => ATLAS.test(url))).toHaveLength(1);
  expect(urls.some((url) => RETINA.test(url))).toBe(false);
  expect(urls.filter((url) => ORIGINAL.test(url))).toHaveLength(0);

  const cover = page.getByRole("button", { name: "Toggle swag collection" });
  await cover.focus();
  await expect
    .poll(() => urls.filter((url) => ORIGINAL.test(url)).length)
    .toBe(6);
  const firstRow = urls.filter((url) => ORIGINAL.test(url));
  await cover.press("Enter");
  const images = page.locator("[data-swag-stack-id] img");
  await expect(images).toHaveCount(102);
  const sources = await images.evaluateAll((items: HTMLImageElement[]) =>
    items.map((image) => image.src)
  );
  expect(sources.slice(0, 6).sort()).toEqual(firstRow.sort());
  expect(sources.every((src) => ORIGINAL.test(src))).toBe(true);
});

test.describe("high-density display", () => {
  test.use({ deviceScaleFactor: 2 });
  test("the bag loads only the 2x preview sheet", async ({ page }) => {
    const urls: string[] = [];
    page.on("request", (request) => urls.push(request.url()));
    await page.goto("/");
    await waitForCanvasEntrance(page);
    await expect(page.locator("[data-swag-bag]")).toHaveAttribute(
      "data-swag-bag",
      "ready"
    );
    expect(urls.filter((url) => ATLAS.test(url))).toEqual([
      expect.stringMatching(RETINA),
    ]);
    expect(urls.some((url) => ORIGINAL.test(url))).toBe(false);
  });
});

test("a missing atlas leaves the plain bag populated", async ({ page }) => {
  const originals = new Set<string>();
  page.on("request", (request) => {
    if (ORIGINAL.test(request.url())) {
      originals.add(request.url());
    }
  });
  await page.route(ATLAS, (route) => route.abort());
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const bag = page.locator('[data-swag-bag="lost"]');
  await expect(bag).toBeVisible();
  await expect.poll(() => originals.size).toBe(29);
});

test("a distant bag starts only when it approaches the viewport", async ({
  page,
}) => {
  // Short enough that the bag (top at y 836) starts past the 240px margin.
  await page.setViewportSize({ width: 1440, height: 500 });
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await page.goto("/");
  await waitForCanvasEntrance(page);
  expect(urls.filter((url) => BAG.test(url) || ORIGINAL.test(url))).toEqual([]);
  const bag = page.locator("[data-swag-bag]");
  await page.mouse.wheel(0, 175);
  await expect(bag).toHaveAttribute("data-swag-bag", "ready");
  await expect(bag).not.toBeInViewport();
  expect(urls.filter((url) => ATLAS.test(url))).toHaveLength(1);
  expect(urls.filter((url) => ORIGINAL.test(url))).toHaveLength(0);
});
