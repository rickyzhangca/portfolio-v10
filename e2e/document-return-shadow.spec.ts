import { expect, type Locator } from "@playwright/test";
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

test("a neighbouring glass folder shades About regardless of drag order", async ({
  page,
}) => {
  await page.setViewportSize({ height: 1100, width: 1440 });
  await page.addInitScript(() =>
    localStorage.setItem("color-scheme", JSON.stringify("light"))
  );
  await page.goto("/");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.locator('html[data-lighting="lamp"]').count()),
    "WebGPU unavailable"
  );
  const paper = page.locator(
    '[data-card-item-id="about-item"] [data-paper-frame]'
  );
  const folder = page.getByRole("button", {
    exact: true,
    name: "Toggle Mintlify",
  });
  const bounds = async (item: Locator) => {
    const box = await item.boundingBox();
    if (!box) {
      throw new Error("Missing shadow fixture");
    }
    return box;
  };
  const origin = await bounds(paper);
  const park = () => page.mouse.move(1120, 780);
  const drag = async (item: Locator, x: number, y: number) => {
    const start = await bounds(item);
    await page.mouse.move(start.x + 100, start.y + 130);
    await page.mouse.down();
    await page.mouse.move(start.x + 115, start.y + 130, { steps: 4 });
    await page.mouse.move(x + 100, y + 130, { steps: 14 });
    await page.mouse.up();
    await park();
    await expect.poll(async () => (await bounds(item)).x).toBeCloseTo(x, 0);
  };
  // The low folder casts only a narrow strip across the 4px gap.
  const edgeWidth = 2;
  const edge = async () => {
    const bytes = await page.screenshot({
      clip: {
        height: 210,
        width: edgeWidth,
        x: origin.x + origin.width - edgeWidth,
        y: origin.y + 55,
      },
    });
    return page.evaluate(async (png) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const ctx = document.createElement("canvas").getContext("2d");
      if (!ctx) {
        throw new Error("Missing canvas context");
      }
      ctx.canvas.height = image.height;
      ctx.drawImage(image, 0, 0);
      const { data } = ctx.getImageData(0, 0, image.width, image.height);
      let sum = 0;
      for (let i = 1; i < data.length; i += 4) {
        sum += data[i] ?? 0;
      }
      return (sum * 4) / data.length;
    }, bytes.toString("base64"));
  };
  await park();
  await drag(folder, origin.x + origin.width + 4, origin.y - 16);
  await page.waitForTimeout(1400);
  const first = await edge();
  await drag(paper, origin.x, origin.y);
  await page.waitForTimeout(1400);
  const last = await edge();
  expect(Math.abs(first - last)).toBeLessThan(2);
  await drag(folder, 624, 236);
  await expect.poll(edge).toBeGreaterThan(first + 15);
});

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
