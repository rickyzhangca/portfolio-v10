import { expect, type Page } from "@playwright/test";
import { test, waitForCanvasEntrance } from "../fixtures";
import {
  expectVisualSnapshot,
  waitForVisualFonts,
  waitForVisualStability,
} from "./helpers";

// Day and night WebGPU references are specific to this machine's GPU.
// Retake rather than compare them on a different GPU.
test.use({ enableLamp: true });

const openLitDesk = async (page: Page, scheme: "light" | "dark") => {
  await page.addInitScript((saved) => {
    localStorage.setItem("color-scheme", JSON.stringify(saved));
  }, scheme);
  await page.goto("/");
  await waitForCanvasEntrance(page);
  await waitForVisualFonts(page);
  const hasAdapter = await page.evaluate(
    async () => !!(await navigator.gpu?.requestAdapter())
  );
  if (!hasAdapter) {
    throw new Error(
      "WebGPU adapter unavailable: the lamp states need a GPU-backed Chromium"
    );
  }
  await expect(page.locator("html")).toHaveAttribute(
    "data-lighting",
    scheme === "dark" ? "nocturne" : "lamp"
  );
};

const openPlayground = (page: Page) =>
  page.getByRole("button", { name: "Open playground", exact: true }).click();

const expandByKeyboard = async (page: Page, name: string) => {
  const toggle = page.getByRole("button", { name, exact: true });
  await toggle.press("Enter");
  await toggle.evaluate((element) => element.blur());
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
};

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} desk`, () => {
    test("captures white oak", async ({ page }) => {
      await openLitDesk(page, scheme);
      await openPlayground(page);
      await page.getByRole("radio", { name: "Variants" }).click();
      await page.getByRole("checkbox", { name: "Apple Store" }).click();
      await expect(
        page.locator('[data-desk-background="white-oak"]')
      ).toBeAttached();
      await page.getByRole("button", { name: "Close playground" }).click();
      await page.mouse.move(0, 0);
      // The usual lamp tolerance misses even a threefold change in grain scale.
      await expectVisualSnapshot(page, `lamp-${scheme}-oak.png`, {
        threshold: scheme === "light" ? 0.055 : 0.035,
      });
      if (scheme === "light") {
        // Isolate the bare oak between Mintlify and RBC from the covers'
        // stochastic frost. The blue return at the right is only 3/255.
        await page.mouse.move(913, 495);
        await waitForVisualStability(page);
        await expect.soft(page).toHaveScreenshot("oak-contact.png", {
          clip: { height: 284, width: 38, x: 897, y: 320 },
          threshold: 0.004,
        });
      }
    });

    test("captures the lit desk", async ({ page }) => {
      await openLitDesk(page, scheme);
      await expectVisualSnapshot(page, `lamp-${scheme}-desk.png`);
    });

    test("captures the silver time machine", async ({ page }) => {
      await openLitDesk(page, scheme);
      await page.mouse.move(720, 500);
      await page.mouse.wheel(150, 520);
      await page.mouse.move(0, 0);
      const car = page.getByRole("button", {
        name: "Time travel to earlier portfolios",
      });
      await expect(car).toBeInViewport();
      await waitForVisualStability(page);
      await expect.soft(car).toHaveScreenshot(`lamp-${scheme}-timecar.png`, {
        threshold: 0.03,
      });
      await expect.soft(car).toMatchAriaSnapshot({
        name: `lamp-${scheme}-timecar.aria.yml`,
      });
      if (scheme === "light") {
        const box = await car.boundingBox();
        if (!box) {
          throw new Error("The time machine has no visible bounds");
        }
        await page.mouse.move(box.x + box.width * 0.22, box.y - 8);
        await waitForVisualStability(page);
        await expect.soft(car).toHaveScreenshot("lamp-light-timecar-near.png", {
          threshold: 0.03,
        });
        await expect.soft(car).toMatchAriaSnapshot({
          name: "lamp-light-timecar.aria.yml",
        });
      }
    });

    test("captures the lit GitHub stack", async ({ page }) => {
      await openLitDesk(page, scheme);
      await expandByKeyboard(page, "Toggle GitHub");
      await expectVisualSnapshot(page, `lamp-${scheme}-github-expanded.png`);
    });

    test("captures the lit writing folder", async ({ page }) => {
      await openLitDesk(page, scheme);
      await expandByKeyboard(page, "Toggle Thoughts folder");
      await expectVisualSnapshot(page, `lamp-${scheme}-writing-expanded.png`);
    });

    test("captures the lit swag collection", async ({ page }) => {
      await openLitDesk(page, scheme);
      await expandByKeyboard(page, "Toggle swag collection");
      await expectVisualSnapshot(page, `lamp-${scheme}-swag-expanded.png`);
    });

    test("captures an article reader over the lit desk", async ({ page }) => {
      await openLitDesk(page, scheme);
      await expandByKeyboard(page, "Toggle Thoughts folder");
      await page
        .getByRole("link", { exact: true, name: "Read Ephemeral Design" })
        .press("Enter");
      await expect(page.getByRole("dialog").locator("h1")).toHaveText(
        "Ephemeral Design"
      );
      await expect(page.locator("article[aria-busy]")).toHaveCount(0);
      await expectVisualSnapshot(page, `lamp-${scheme}-article-reader.png`);
    });

    test("captures the playground", async ({ page }) => {
      await openLitDesk(page, scheme);
      await openPlayground(page);
      await expect(
        page.getByRole("button", { name: "Close playground" })
      ).toBeVisible();
      await expectVisualSnapshot(page, `lamp-${scheme}-playground.png`);
    });
  });
}

test("captures the cursor variants", async ({ page }) => {
  await openLitDesk(page, "light");
  await openPlayground(page);
  await page.getByRole("radio", { name: "Variants", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "More native" })
  ).toBeChecked();
  await page.mouse.move(0, 0);
  await expectVisualSnapshot(page, "lamp-cursor-variants.png");
});

// The playground's Render panel relights the whole desk; each pass is its own
// look of every lit surface, so each gets a state (by day: the passes do not
// depend on the scheme beyond the light they are keyed by).
test.describe("render passes", () => {
  const openRenderPanel = async (page: Page) => {
    await openLitDesk(page, "light");
    await openPlayground(page);
    await page.getByRole("radio", { name: "Render", exact: true }).click();
    await expect(
      page.getByRole("checkbox", { name: "Final", exact: true })
    ).toBeChecked();
  };

  for (const pass of ["Clay", "Normals", "Albedo", "Occlusion", "Height"]) {
    test(`captures the ${pass.toLowerCase()} pass`, async ({ page }) => {
      await openRenderPanel(page);
      const option = page.getByRole("checkbox", { name: pass, exact: true });
      await option.click();
      await expect(option).toBeChecked();
      await page.mouse.move(0, 0);
      await expectVisualSnapshot(page, `lamp-pass-${pass.toLowerCase()}.png`);
    });
  }

  // Redraws flashes each surface as it presents a frame, so it is left out.
  test("captures the shadow proxy and light rig overlays", async ({ page }) => {
    await openRenderPanel(page);
    for (const overlay of ["Shadow proxies", "Light rig"]) {
      const toggle = page.getByRole("switch", { name: overlay, exact: true });
      // biome-ignore lint/performance/noAwaitInLoops: each toggle redraws the overlay the next reads
      await toggle.click();
      await expect(toggle).toBeChecked();
    }
    await page.mouse.move(0, 0);
    await expectVisualSnapshot(page, "lamp-overlays.png");
  });
});
