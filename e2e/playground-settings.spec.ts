import { expect } from "@playwright/test";
import { openSchemeControl } from "./color-scheme-support";
import { test, waitForCanvasEntrance } from "./fixtures";

test.use({
  channel: "chromium",
  colorScheme: "light",
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
});

test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "desktop WebGPU control"
);

test("restores playground overrides and clears only the settings reset", async ({
  page,
}) => {
  await openSchemeControl(page);
  const open = page.getByRole("button", { name: "Open playground" });
  const panel = page.getByRole("dialog", { name: "Playground" });
  const toolbar = page.getByRole("toolbar", { name: "Canvas controls" });
  const badge = toolbar.getByText("4", { exact: true });
  const height = panel.getByRole("slider", { name: "Height" });
  const lighting = panel.getByRole("radio", { name: "Lighting" });
  const render = panel.getByRole("radio", { name: "Render" });
  const variants = panel.getByRole("radio", { name: "Variants" });
  const clay = panel.getByRole("checkbox", { name: "Clay" });
  const rig = panel.getByRole("switch", { name: "Light rig" });
  const cursor = panel.getByRole("checkbox", { name: "Pointer allowed" });
  const root = page.locator("html");

  await expect(open).not.toHaveAttribute("aria-describedby");
  await open.click();
  await height.press("ArrowRight");
  await expect(open).toHaveAccessibleDescription("1 override");
  await render.click();
  await clay.click();
  await rig.click();
  await variants.click();
  await cursor.click();

  await page.reload();
  await waitForCanvasEntrance(page);
  await expect(root).toHaveAttribute("data-render-pass", "clay");
  await expect(root).toHaveAttribute("data-cursor-mode", "pointer-allowed");
  await expect(open).toHaveAccessibleDescription("4 overrides");
  await expect(badge).toBeVisible();
  await expect(badge).toHaveCSS("font-size", "10px");
  await expect(toolbar.locator("[data-glass-marquee]")).toHaveCount(0);
  const [buttonBox, badgeBox] = await Promise.all([
    open.boundingBox(),
    badge.boundingBox(),
  ]);
  if (!(buttonBox && badgeBox)) {
    throw new Error("Missing Playground button or badge bounds");
  }
  expect(badgeBox.x + badgeBox.width / 2).toBeGreaterThan(
    buttonBox.x + buttonBox.width * 0.75
  );
  expect(badgeBox.y + badgeBox.height / 2).toBeLessThan(
    buttonBox.y + buttonBox.height * 0.25
  );
  await open.click();
  await expect(lighting).toBeChecked();
  await expect(height).toHaveValue("300");
  await render.click();
  await expect(clay).toBeChecked();
  await expect(rig).toBeChecked();
  await panel.getByRole("button", { name: "Reset render" }).click();
  await expect(open).toHaveAccessibleDescription("2 overrides");
  await variants.click();
  await expect(cursor).toBeChecked();
  await panel.getByRole("button", { name: "Reset variants" }).click();
  await expect(open).toHaveAccessibleDescription("1 override");
  await lighting.click();
  await expect(height).toHaveValue("300");
  await panel.getByRole("button", { name: "Reset lighting" }).click();
  await expect(open).not.toHaveAttribute("aria-describedby");
  expect(
    await page.evaluate(() => localStorage.getItem("playground-settings"))
  ).toBeNull();
});
