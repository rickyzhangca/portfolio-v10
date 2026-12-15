import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

const BAKE_NAME = /(?:arrowhead|basic-dart)-(?:maps|prt)/u;

test.use({
  channel: "chromium",
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
});
test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "requires desktop WebGPU"
);

test("plane reconstruction keeps both blur targets at one light tile", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!window.GPUDevice) {
      return;
    }
    const create = GPUDevice.prototype.createTexture;
    const tiles: number[][] = [];
    Object.assign(window, { planeTiles: tiles });
    GPUDevice.prototype.createTexture = function (descriptor) {
      const texture = create.call(this, descriptor);
      if (texture.label === "Plane shadow coverage") {
        tiles.push([texture.width, texture.height]);
      }
      return texture;
    };
  });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.getByRole("radiogroup", { name: "Color scheme" }).count()),
    "WebGPU adapter unavailable"
  );
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, "planeTiles")))
    .toEqual([
      [192, 144],
      [192, 144],
    ]);
});

test("the desk fetches the second paper plane bake only when selected", async ({
  page,
}) => {
  const bakes = new Set<string>();
  page.on("request", (request) => {
    const name = BAKE_NAME.exec(request.url())?.[0];
    if (name) {
      bakes.add(name);
    }
  });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.getByRole("radiogroup", { name: "Color scheme" }).count()),
    "WebGPU adapter unavailable"
  );
  expect([...bakes].sort()).toEqual(["arrowhead-maps", "arrowhead-prt"]);

  await page.getByRole("button", { name: "Playground" }).click();
  await page.getByRole("radio", { name: "Variants" }).click();
  const dart = page.getByRole("checkbox", { name: "Basic dart" });
  await dart.click();
  await expect(dart).toBeChecked();
  await expect
    .poll(() => [...bakes].sort())
    .toEqual([
      "arrowhead-maps",
      "arrowhead-prt",
      "basic-dart-maps",
      "basic-dart-prt",
    ]);
});
