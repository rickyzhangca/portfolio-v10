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
