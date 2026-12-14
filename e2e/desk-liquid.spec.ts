import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

test.use({
  channel: "chromium",
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
});
test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "requires desktop WebGPU"
);

test("a second pour follows the first outward and stops computing on settlement", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (typeof GPUCommandEncoder === "undefined") {
      return;
    }
    const { beginComputePass } = GPUCommandEncoder.prototype;
    GPUCommandEncoder.prototype.beginComputePass = function (descriptor) {
      if (descriptor?.label === "Desk liquid") {
        performance.mark("liquid-step");
      }
      return beginComputePass.call(this, descriptor);
    };
  });
  const steps = () =>
    page.evaluate(() => performance.getEntriesByName("liquid-step").length);
  await page.goto("/");
  await waitForCanvasEntrance(page);
  await page.getByRole("button", { name: "Open playground" }).click();
  await page.getByRole("radio", { name: "Variants" }).click();
  const oak = page.getByRole("checkbox", { name: "White Oak" });
  const desk = page.locator("canvas[data-desk-background]");
  expect(await steps()).toBe(0);
  await oak.click();
  await expect(desk).toHaveAttribute("data-desk-background", "white-oak");
  const first = await steps();
  expect(first).toBeGreaterThan(1);
  await page.getByRole("checkbox", { name: "Laminate" }).click();
  await expect.poll(steps).toBeGreaterThan(first + 3);
  await expect(desk).toHaveAttribute("data-material-wave", "laminate");
  await oak.click();
  await expect(desk).toHaveAttribute("data-material-wave", "white-oak");
  await expect(desk).not.toHaveAttribute("data-material-wave");
  await expect(desk).toHaveAttribute("data-desk-background", "white-oak");
  const settled = await steps();
  await page.mouse.move(100, 100, { steps: 12 });
  expect(await steps()).toBe(settled);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("checkbox", { name: "Laminate" }).click();
  await expect(desk).toHaveAttribute("data-desk-background", "laminate");
  expect(await steps()).toBe(settled);
});
