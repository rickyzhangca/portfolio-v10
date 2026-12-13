import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

// The plane's rotated 416 × 232 box is mostly empty desk: only the paper
// itself (this variant's silhouette) may lift it or take a click.
test("the paper plane reacts only over its paper", async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.includes("desktop"), "Desktop desk toy");
  await page.goto("/");
  await waitForCanvasEntrance(page);

  const button = page.getByRole("button", { name: "Toggle fun projects" });
  const plane = button.locator("[data-paper-plane]");
  const hit = button.locator("[data-paper-plane-hit]");
  const clipPath = () =>
    hit.evaluate((element) => getComputedStyle(element).clipPath);
  const box = await button.boundingBox();
  const planeBox = await plane.boundingBox();
  if (!(box && planeBox)) {
    throw new Error("Paper plane has no rendered bounds");
  }
  const resting = await clipPath();

  // Inside the button's rectangle, but beside the paper.
  await page.mouse.move(box.x + 12, box.y + 12);
  const corner = await page.evaluate(
    ([x, y]) =>
      Boolean(document.elementFromPoint(x, y)?.closest("[data-paper-plane]")),
    [box.x + 12, box.y + 12]
  );
  expect(corner).toBe(false);
  expect(await clipPath()).toBe(resting);

  // Over the paper's middle.
  await page.mouse.move(
    planeBox.x + planeBox.width / 2,
    planeBox.y + planeBox.height / 2
  );
  await expect.poll(clipPath).not.toBe(resting);
});
