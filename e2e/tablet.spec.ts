import { expect, type Page } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import { centerOf, readCamera } from "./touch-support";

const FLIGHT_MODULE = /\/(?:moss-world|plane-flight-overlay)[.-]/u;

async function startSwipe(page: Page, x: number, y: number) {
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
  return async () => {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await client.detach();
  };
}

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
    const release = await startSwipe(page, x, y);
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
    await release();
  });

  test("panning from the plane does not warm a flight, but tapping opens it", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "CDP touch injection");
    await page.emulateMedia({ reducedMotion: "reduce" });
    const flights: string[] = [];
    page.on("request", (request) => {
      if (FLIGHT_MODULE.test(request.url())) {
        flights.push(request.url());
      }
    });
    await page.goto("/");
    await waitForCanvasEntrance(page);
    const plane = page.locator("[data-paper-plane]");
    const center = () =>
      plane.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      });
    const { x, y } = await center();
    const start = await readCamera(page);
    const release = await startSwipe(page, x, y);
    await release();
    await expect
      .poll(async () => (await readCamera(page)).x)
      .toBeLessThan(start.x - 50);
    await expect(plane).toBeVisible();
    expect(flights).toEqual([]);
    await plane.tap();
    await expect(
      page.getByRole("dialog", { name: "Moss World" })
    ).toBeVisible();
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
