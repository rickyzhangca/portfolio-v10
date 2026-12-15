import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

test("the paper plane keeps its screen position when entering and leaving the flight overlay", async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.includes("desktop"), "Desktop desk toy");
  await page.goto("/");
  await waitForCanvasEntrance(page);

  const plane = page.locator("[data-paper-plane]");
  const artwork = plane.locator("svg:has(image)");
  const restingY = await artwork.evaluate((el) => el.getBoundingClientRect().y);
  const box = await plane.boundingBox();
  if (!box) {
    throw new Error("Missing paper plane bounds");
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect
    .poll(() => artwork.evaluate((el) => el.getBoundingClientRect().y))
    .toBeLessThan(restingY - 15);

  const handoffs = await page.evaluateHandle(() => {
    const samples: { launch: number | null; landing: number | null } = {
      landing: null,
      launch: null,
    };
    const bounds = (parent: Element) =>
      Array.from(parent.querySelectorAll("svg:has(image) > g > polygon")).map(
        (wing) => {
          const { bottom, left, right, top } = wing.getBoundingClientRect();
          return [left, top, right, bottom];
        }
      );
    const desk = document.querySelector("[data-paper-plane]");
    if (!desk) {
      throw new Error("Missing desk plane");
    }

    let activeOverlay: Element | null = null;
    let frames: MutationObserver | undefined;
    const portals = new MutationObserver(() => {
      const overlay = document.querySelector("[data-plane-flight-overlay]");
      if (overlay === activeOverlay) {
        return;
      }
      activeOverlay = overlay;
      frames?.disconnect();
      const carrier = overlay?.querySelector("div:has(svg image)");
      if (!carrier) {
        return;
      }
      const takeoff =
        overlay?.getAttribute("data-plane-flight-overlay") === "takeoff";
      frames = new MutationObserver(() => {
        if (getComputedStyle(carrier).opacity === "0") {
          return;
        }
        const resting = bounds(desk).flat();
        const flying = bounds(carrier).flat();
        if (resting.length === 0 || resting.length !== flying.length) {
          return;
        }
        const drift = Math.max(
          ...resting.map((edge, index) =>
            Math.abs(edge - (flying[index] ?? Number.POSITIVE_INFINITY))
          )
        );
        if (takeoff) {
          samples.launch = drift;
          frames?.disconnect();
        } else {
          samples.landing = drift;
        }
      });
      frames.observe(carrier, { attributeFilter: ["style"] });
    });
    portals.observe(document.body, { childList: true });
    return samples;
  });

  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator("[data-moss-back]")).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.locator('[data-plane-flight-overlay="takeoff"]')
  ).toHaveCount(0);
  const { launch } = await handoffs.jsonValue();
  expect
    .soft(
      launch ?? Number.POSITIVE_INFINITY,
      "launch wing displacement in CSS px"
    )
    .toBeLessThan(1);

  await page.keyboard.press("Escape");
  const landing = page.locator('[data-plane-flight-overlay="landing"]');
  await expect(landing).toBeAttached({ timeout: 10_000 });
  await expect(landing).toHaveCount(0, { timeout: 10_000 });
  await expect(artwork).toBeVisible();

  const { landing: touchdown } = await handoffs.jsonValue();
  expect(
    touchdown ?? Number.POSITIVE_INFINITY,
    "landing wing displacement in CSS px"
  ).toBeLessThan(1);
});

test("reduced motion returns to the desk without either plane flight", async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.includes("desktop"), "Desktop desk toy");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await waitForCanvasEntrance(page);

  const plane = page.getByRole("button", { name: "Toggle fun projects" });
  const world = page.getByRole("dialog", { name: "Moss World" });
  const flight = page.locator("[data-plane-flight-overlay]");
  await plane.press("Enter");
  await expect(world).toBeVisible();
  await expect(flight).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(world).toHaveCount(0);
  await expect(plane).toBeFocused();
  await expect(flight).toHaveCount(0);
});
