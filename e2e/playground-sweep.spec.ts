import { expect, type Locator } from "@playwright/test";
import { openSchemeControl } from "./color-scheme-support";
import { test } from "./fixtures";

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

test("the scheme sweep paints lighting details only on the Lighting tab", async ({
  page,
}) => {
  const scheme = await openSchemeControl(page);
  const light = scheme.getByRole("radio", { name: "Light" });
  const dark = scheme.getByRole("radio", { name: "Dark" });
  await page.getByRole("button", { name: "Open playground" }).click();
  const panel = page.getByRole("dialog", { name: "Playground" });
  const wave = panel.locator(".playground-wave");
  const counts = await page.evaluateHandle(() => {
    const paints = { digits: 0, dial: 0 };
    const { fillText, roundRect } = CanvasRenderingContext2D.prototype;
    // The sweep paints its source pictures into detached 2D canvases.
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (
        !this.canvas.isConnected &&
        text.length === 1 &&
        "0123456789".includes(text)
      ) {
        paints.digits += 1;
      }
      fillText.call(this, text, ...args);
    };
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, ...args) {
      if (!this.canvas.isConnected && x === -16 && y === -1.5) {
        paints.dial += 1;
      }
      roundRect.call(this, x, y, ...args);
    };
    return paints;
  });

  const checkTab = async (name: string) => {
    const tab = panel.getByRole("radio", { name });
    await tab.click();
    const sweep = async (radio: Locator) => {
      await counts.evaluate((paints) => {
        paints.digits = 0;
        paints.dial = 0;
      });
      await radio.click();
      await expect(wave).toBeVisible();
      await expect(wave).toHaveCount(0, { timeout: 5000 });
      await expect(tab).toBeChecked();
      const { digits, dial } = await counts.jsonValue();
      if (name === "Lighting") {
        expect(digits).toBeGreaterThan(0);
        expect(dial).toBeGreaterThan(0);
      } else {
        expect({ digits, dial }, name).toEqual({ digits: 0, dial: 0 });
      }
    };
    await sweep(dark);
    await sweep(light);
  };
  await checkTab("Variants");
  await checkTab("Render");
  await checkTab("Lighting");
});
