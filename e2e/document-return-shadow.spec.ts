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

for (const scheme of ["light", "dark"] as const) {
  for (const kind of ["about", "resume"] as const) {
    test(`${kind} returns without a separate card-sized shadow in ${scheme}`, async ({
      page,
    }, testInfo) => {
      await page.addInitScript(
        (value) => localStorage.setItem("color-scheme", value),
        scheme
      );
      await page.goto("/");
      await waitForCanvasEntrance(page);
      test.skip(
        !(await page.getByRole("radiogroup", { name: "Color scheme" }).count()),
        "WebGPU adapter unavailable"
      );
      const trigger = page.getByRole("button", {
        exact: true,
        includeHidden: true,
        name: `Open ${kind}`,
      });
      await trigger.press("Enter");
      const dialog = page.getByRole("dialog");
      await expect(dialog.locator("[data-paper-surface]")).toHaveCSS(
        "transform",
        "none"
      );
      const frames = await trigger.evaluate(async (button) => {
        const frame = button.querySelector<HTMLElement>("[data-paper-frame]");
        const paper = frame?.querySelector<HTMLElement>("[data-paper-surface]");
        const edge = frame?.querySelector<HTMLElement>(
          ":scope > [aria-hidden] > div"
        );
        const layers =
          frame?.querySelectorAll<HTMLCanvasElement>(":scope > canvas");
        const close = document.querySelector<HTMLElement>(
          '[role="dialog"] button[aria-label="Close reader"]'
        );
        if (!(frame && paper && edge && layers?.length && close)) {
          throw new Error("Missing lit document projection");
        }
        const samples: {
          delta: number;
          edgeOpacity: number;
          lightingOpacity: number;
        }[] = [];
        close.click();
        const start = performance.now();
        await new Promise<void>((resolve) => {
          const record = () => {
            samples.push({
              delta:
                paper.getBoundingClientRect().width -
                frame.getBoundingClientRect().width,
              edgeOpacity: Number(getComputedStyle(edge).opacity),
              lightingOpacity: Math.max(
                ...Array.from(layers, (layer) =>
                  Number(getComputedStyle(layer).opacity)
                )
              ),
            });
            if (performance.now() - start > 1800) {
              resolve();
            } else {
              requestAnimationFrame(record);
            }
          };
          requestAnimationFrame(record);
        });
        return samples;
      });
      await testInfo.attach("document-return-frames", {
        body: JSON.stringify(frames),
        contentType: "application/json",
      });
      const moving = frames.filter((frame) => frame.delta > 1);
      expect(moving.length).toBeGreaterThan(2);
      expect(moving.every((frame) => frame.lightingOpacity === 0)).toBe(true);
      expect(moving.every((frame) => frame.edgeOpacity === 0)).toBe(true);
      await expect(dialog).toHaveCount(0);
      await expect(
        trigger.locator("[data-paper-frame] > canvas.z-10")
      ).toHaveCSS("opacity", "1");
    });
  }
}
