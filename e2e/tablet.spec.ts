import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import { centerOf, readCamera } from "./touch-support";

test.use({
  colorScheme: "dark",
  enableLamp: true,
  viewport: { width: 1194, height: 834 },
});
test.skip(
  ({ isMobile, browserName }) => isMobile || browserName === "firefox",
  "Run once per Chromium and WebKit desktop engine"
);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "gpu", {
      value: {
        requestAdapter: () => {
          performance.mark("adapter-request");
          return Promise.resolve(null);
        },
      },
    });
  });
});

test.describe("touch-first tablet", () => {
  test.use({ hasTouch: true });

  test("keeps the wide desk and opens folders without the lamp", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForCanvasEntrance(page);
    await expect(page.getByRole("note")).toHaveText(
      "Get the full experience on desktop"
    );
    await expect(
      page.getByRole("button", { name: "Toggle fun projects" })
    ).toBeAttached();
    expect(
      await page.evaluate(() => performance.getEntriesByName("adapter-request"))
    ).toHaveLength(0);
    const github = page.getByRole("button", {
      name: "Toggle GitHub",
      exact: true,
    });
    await github.tap();
    await expect(github).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("note")).toHaveCount(0);
    await expect(page.locator("[data-dof-backdrop]")).toHaveCSS(
      "backdrop-filter",
      "none"
    );
  });

  test("a horizontal swipe over a folder pans with its CSS shadow", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "CDP touch injection");
    await page.goto("/");
    await waitForCanvasEntrance(page);
    const start = await readCamera(page);
    const { x, y } = await centerOf(page, "Toggle GitHub");
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (const delta of [30, 60, 90, 120]) {
      // biome-ignore lint/performance/noAwaitInLoops: ordered swipe samples
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x - delta, y }],
      });
    }
    await expect
      .poll(async () => (await readCamera(page)).x)
      .toBeLessThan(start.x - 50);
    const folder = page
      .locator('[data-card-stack-id="github-stack"] [data-folder-open]')
      .first();
    expect(
      await folder.evaluate((el) => getComputedStyle(el, "::before").boxShadow)
    ).not.toBe("none");
    await expect(page.locator("[data-lamp-room]")).toHaveCount(0);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await client.detach();
  });
});

test("a touch-capable MacIntel iPad with a fine pointer skips lighting", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "platform", { value: "MacIntel" });
    Object.defineProperty(navigator, "maxTouchPoints", { value: 5 });
  });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  await expect(page.getByRole("note")).toHaveText(
    "Get the full experience on desktop"
  );
  expect(
    await page.evaluate(() => performance.getEntriesByName("adapter-request"))
  ).toHaveLength(0);
});
