import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

for (const viewport of [
  { width: 1430, height: 1210 },
  { width: 1492, height: 1272 },
  { width: 390, height: 844 },
]) {
  test(`initial placement keeps 32px above and left at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await waitForCanvasEntrance(page);
    const profile = page.getByAltText("Profile pic", { exact: true }).first();
    await expect
      .poll(async () => {
        const bounds = await profile.boundingBox();
        return bounds && Math.min(bounds.x, bounds.y);
      })
      .toBeGreaterThanOrEqual(32);
  });
}

test("the receding desk reveals objects beyond its original viewport during Moss flight", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const wrapper = page.locator(".react-transform-wrapper");
  const desk = page.locator(".fixed.inset-0").filter({ has: wrapper });
  const cover = page.getByRole("button", {
    name: "Toggle Mosaic",
    exact: true,
  });

  // Hold a mid-flight pose so the clip is tested even without a WebGPU adapter.
  await wrapper.evaluate((el) => {
    el.style.transform = "scale(0.45)";
  });
  await expect(cover).not.toBeInViewport();
  await desk.evaluate((el) => el.setAttribute("data-moss-flight", ""));
  await expect(cover).toBeInViewport({ ratio: 0.99 });
  await desk.evaluate((el) => el.removeAttribute("data-moss-flight"));
  await expect(cover).not.toBeInViewport();
});

test("initial canvas and resize preserve the scene origin", async ({
  page,
}) => {
  await page.setViewportSize({ width: 2000, height: 1080 });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const content = page.locator(".react-transform-component");
  const origin = await content.evaluate((element) => {
    const { x, y } = element.getBoundingClientRect();
    return { x, y };
  });
  const cover = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });

  for (const viewport of [
    { width: 2000, height: 1080 },
    { width: 1024, height: 768 },
    { width: 2000, height: 1080 },
  ]) {
    // biome-ignore lint/performance/noAwaitInLoops: each step depends on the browser state left by the previous one
    await page.setViewportSize(viewport);
    await expect
      .poll(() =>
        content.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          return {
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
          };
        })
      )
      .toEqual({ ...origin, ...viewport });
    await expect
      .poll(async () => {
        const bounds = await cover.boundingBox();
        return bounds && { x: bounds.x, y: bounds.y };
      })
      .toEqual({ x: origin.x + 80, y: origin.y + 200 });
  }
});
