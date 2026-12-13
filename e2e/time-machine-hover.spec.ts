import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import {
  centerOffset,
  openTimeMachine,
  versionWindow,
} from "./time-machine-support";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
});

test("a window one click opens lights up under the pointer", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page);
  const focusedVeil = page.locator(
    '[data-time-machine-window="v9"] [data-time-machine-veil]'
  );
  const pastVeil = versionWindow(page, "v8").locator(
    "[data-time-machine-veil]"
  );
  const veilOf = (veil: typeof focusedVeil) =>
    veil.evaluate((element) => Number((element as HTMLElement).style.opacity));
  await expect
    .poll(() => centerOffset(page, versionWindow(page, "v9")))
    .toBeLessThan(1.5);
  // Safari can show keyboard focus after a programmatic focus from a click.
  // Read only the pointer lift here.
  await versionWindow(page, "v9").locator("button").blur();
  await page.mouse.move(10, 10);
  await expect.poll(() => veilOf(focusedVeil)).toBeGreaterThan(0.01);

  // Mar 2026 lies wholly on screen: it rises and its veil clears.
  const focused = await versionWindow(page, "v9").boundingBox();
  if (!focused) {
    throw new Error("Mar 2026's window is missing");
  }
  await page.mouse.move(
    focused.x + focused.width / 2,
    focused.y + focused.height / 2
  );
  await expect.poll(() => veilOf(focusedVeil)).toBeLessThan(0.001);

  // The screen's edge cuts the next window: a click only slides it, so it
  // stays down, and Mar 2026 settles back.
  const viewportWidth = page.viewportSize()?.width ?? 0;
  await page.mouse.move(viewportWidth - 10, focused.y + focused.height / 2);
  await expect.poll(() => veilOf(focusedVeil)).toBeGreaterThan(0.01);
  await expect.poll(() => veilOf(pastVeil)).toBeGreaterThan(0.01);

  // Hovering and clicking the date label behaves like hovering and clicking
  // its window: it lifts Mar 2026 and opens it on click.
  const label = page
    .getByRole("dialog", { name: "Time machine" })
    .getByText("Mar 2026", { exact: true });
  const labelBox = await label.boundingBox();
  if (!labelBox) {
    throw new Error("Mar 2026's date label is missing");
  }
  await page.mouse.move(
    labelBox.x + labelBox.width / 2,
    labelBox.y + labelBox.height / 2
  );
  await expect.poll(() => veilOf(focusedVeil)).toBeLessThan(0.001);
  await expect(page.locator("[data-time-machine-scroller]")).toHaveCSS(
    "cursor",
    "pointer"
  );
  await page.mouse.click(
    labelBox.x + labelBox.width / 2,
    labelBox.y + labelBox.height / 2
  );
  const close = page.getByRole("button", { name: "Back to all versions" });
  await expect(close).toBeFocused();
  // Empty dark space around an open window is non-interactive.
  await page.mouse.click(10, 10);
  await expect(page.locator("[data-time-machine-scroller]")).toHaveCSS(
    "pointer-events",
    "none"
  );
  await expect(close.locator("..")).toHaveCSS("opacity", "1");
});

test("the timeline's sides go soft and clear when a version opens", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  // An opacity below 1 on a side would make it its layers' backdrop root,
  // and they would blur nothing until the fade ended: only layers fade.
  const sampling = page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let lowest = 1;
        const started = performance.now();
        const sample = () => {
          for (const side of document.querySelectorAll(
            "[data-time-machine-depth]"
          )) {
            lowest = Math.min(lowest, Number(getComputedStyle(side).opacity));
          }
          if (performance.now() - started < 800) {
            requestAnimationFrame(sample);
          } else {
            resolve(lowest);
          }
        };
        requestAnimationFrame(sample);
      })
  );
  await openTimeMachine(page);
  expect(await sampling).toBe(1);
  const sides = page.locator("[data-time-machine-depth]");
  await expect(sides).toHaveCount(2);
  await Promise.all(
    (await sides.all()).map((side) =>
      expect(side).toHaveCSS("visibility", "visible")
    )
  );
  await Promise.all(
    (await sides.locator("> div").all()).map((layer) =>
      expect(layer).toHaveCSS("opacity", "1")
    )
  );
  // The scroller covers the windows: open the middle one by position.
  const v9 = page.locator('[data-time-machine-window="v9"]');
  const viewportWidth = page.viewportSize()?.width ?? 0;
  await expect
    .poll(async () => {
      const box = await v9.boundingBox();
      return box ? Math.abs(box.x + box.width / 2 - viewportWidth / 2) : 1e9;
    })
    .toBeLessThan(1.5);
  const box = await v9.boundingBox();
  if (!box) {
    throw new Error("v9's window is missing");
  }
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(
    page.getByRole("button", { name: "Back to all versions" })
  ).toBeFocused();
  await Promise.all(
    (await sides.all()).map((side) =>
      expect(side).toHaveCSS("visibility", "hidden")
    )
  );
});

test("quick presses of a step button add up", async ({ page }) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 640,
    "phones have no time machine"
  );
  await openTimeMachine(page);
  const viewportWidth = page.viewportSize()?.width ?? 0;
  const older = page.getByRole("button", { name: "Older version" });
  // The buttons rise with the opening camera; press once they rest.
  await older.click({ trial: true });
  // Three presses before the first glide has landed: three windows along.
  for (let press = 0; press < 3; press += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: the presses are sequential by design.
    await older.click({ force: true });
  }
  await expect
    .poll(async () => {
      const box = await page
        .locator('[data-time-machine-window="2022-05"]')
        .boundingBox();
      return box
        ? Math.abs(box.x + box.width / 2 - viewportWidth / 2)
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(1.5);
});
