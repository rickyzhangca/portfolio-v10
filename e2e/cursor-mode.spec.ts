import { expect, type Locator } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

test.use({
  channel: "chromium",
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
});
test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "requires desktop WebGPU to open Playground"
);

const expectCheckboxLabelGaps = async (group: Locator, count: number) => {
  const checkboxes = group.getByRole("checkbox");
  await expect(checkboxes).toHaveCount(count);
  await expect
    .poll(() =>
      checkboxes.evaluateAll((elements) =>
        elements.map((checkbox) => {
          const label =
            checkbox instanceof HTMLButtonElement ? checkbox.labels?.[0] : null;
          if (!label?.firstElementChild) {
            throw new Error("Checkbox is missing its label text");
          }
          return (
            (label.firstElementChild.getBoundingClientRect().left -
              checkbox.getBoundingClientRect().right) /
            (checkbox.getBoundingClientRect().width / checkbox.clientWidth)
          );
        })
      )
    )
    .toEqual(Array.from({ length: count }, () => expect.closeTo(8, 1)));
};

test.describe("Retina desk", () => {
  test.use({ deviceScaleFactor: 2 });
  test("background loads only on selection and respects reset during loading", async ({
    page,
  }) => {
    const requests: string[] = [];
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      "**/{white-oak,oak-fibres,oak-room}*.webp",
      async (route) => {
        requests.push(route.request().url());
        await pending;
        await route.continue();
      }
    );
    await page.goto("/");
    await waitForCanvasEntrance(page);
    await page.getByRole("button", { name: "Open playground" }).click();
    await page.getByRole("radio", { name: "Variants" }).click();
    const group = page.getByRole("group", { name: "Background" });
    await expectCheckboxLabelGaps(group, 2);
    const oak = group.getByRole("checkbox", { name: "White Oak" });
    const laminate = group.getByRole("checkbox", { name: "Laminate" });
    const desk = page.locator("canvas[data-desk-background]");
    await expect(laminate).toBeChecked();
    expect(requests).toHaveLength(0);
    await oak.press("Space");
    await expect(oak).toBeChecked();
    await expect(oak).toBeFocused();
    await expect.poll(() => requests.length).toBe(3);
    await page.getByRole("button", { name: "Reset variants" }).click();
    await expect(laminate).toBeChecked();
    const loaded = page.waitForEvent("requestfinished", (request) =>
      request.url().includes("white-oak")
    );
    release();
    await loaded;
    await expect(desk).toHaveAttribute("data-desk-background", "laminate");
    await oak.click();
    await expect(desk).toHaveAttribute("data-material-wave", "white-oak");
    await expect(desk).toHaveAttribute("data-desk-background", "white-oak");
    const { width, height } = await page.evaluate(() => ({
      height: window.innerHeight,
      width: window.innerWidth,
    }));
    await expect(desk).toHaveJSProperty("width", width * 2);
    await expect(desk).toHaveJSProperty("height", height * 2);
    await expect(laminate).not.toBeChecked();
    await laminate.click();
    await expect(desk).toHaveAttribute("data-material-wave", "laminate");
    await expect(desk).toHaveAttribute("data-desk-background", "laminate");
    await expect(desk).toHaveJSProperty("width", width / 2);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await oak.click();
    await expect(desk).toHaveAttribute("data-desk-background", "white-oak");
    await expect(desk).not.toHaveAttribute("data-material-wave");
    expect(requests).toHaveLength(3);
  });
  test("a missing fibre map keeps the neutral desk and allows retry", async ({
    page,
  }) => {
    await page.route("**/oak-fibres*.webp", (route) => route.abort(), {
      times: 1,
    });
    await page.goto("/");
    await waitForCanvasEntrance(page);
    await page.getByRole("button", { name: "Open playground" }).click();
    await page.getByRole("radio", { name: "Variants" }).click();
    const oak = page.getByRole("checkbox", { name: "White Oak" });
    await oak.click();
    await expect(
      page.getByRole("checkbox", { name: "Laminate" })
    ).toBeChecked();
    await expect(oak).not.toBeChecked();
    await oak.click();
    await expect(page.locator("canvas[data-desk-background]")).toHaveAttribute(
      "data-desk-background",
      "white-oak"
    );
  });
});

test("cursor variants switch controls and drag surfaces without changing their behavior", async ({
  page,
}) => {
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const playground = page.getByRole("button", {
    exact: true,
    name: "Open playground",
  });
  test.skip(!(await playground.count()), "WebGPU adapter unavailable");

  const cover = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });
  const draggable = page.locator(".cursor-grab").filter({ has: cover });
  await expect(playground).toHaveCSS("cursor", "default");
  await expect(draggable).toHaveCSS("cursor", "default");

  await playground.click();
  await page.getByRole("radio", { name: "Render" }).click();
  await expectCheckboxLabelGaps(
    page.getByRole("group", { name: "Shading" }),
    6
  );
  await page.getByRole("radio", { name: "Variants" }).click();
  const cursor = page.getByRole("group", { name: "Cursor" });
  await expectCheckboxLabelGaps(cursor, 2);
  await expectCheckboxLabelGaps(
    page.getByRole("group", { name: "Paper airplane" }),
    2
  );
  const native = cursor.getByRole("checkbox", { name: "More native" });
  const pointer = cursor.getByRole("checkbox", { name: "Pointer allowed" });
  await expect(native).toBeChecked();
  await native.press("Tab");
  await expect(pointer).toBeFocused();
  await page.keyboard.press("Space");
  await expect(pointer).toBeChecked();
  await expect(native).not.toBeChecked();
  await page.keyboard.press("Space");
  await expect(pointer).toBeFocused();
  await expect(pointer).toBeChecked();
  await expect(
    cursor.locator("label").filter({ hasText: "Pointer allowed" })
  ).toHaveCSS("text-decoration-line", "underline");
  await expect(pointer).toHaveCSS("cursor", "pointer");
  await expect(draggable).toHaveCSS("cursor", "grab");

  await page.getByRole("button", { name: "Close playground" }).click();
  await expect(playground).toHaveCSS("cursor", "pointer");
  await playground.click();
  await expect(pointer).toBeChecked();
  await cursor
    .locator("label")
    .filter({ hasText: "More native" })
    .click({ position: { x: 4, y: 9 } });
  await expect(native).toBeChecked();
  await pointer.click();
  await page.getByRole("button", { name: "Reset variants" }).click();
  await expect(native).toBeChecked();
  await expect(pointer).toHaveCSS("cursor", "default");
  await expect(draggable).toHaveCSS("cursor", "default");

  await page.getByRole("button", { name: "Close playground" }).click();
  await cover.press("Enter");
  await expect(cover).toHaveAttribute("aria-expanded", "true");
});
