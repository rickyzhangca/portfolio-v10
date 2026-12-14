import { expect, type Locator, type Page } from "@playwright/test";
import { waitForCanvasEntrance } from "../fixtures";
import { waitForVisibleImages } from "./image-helpers";
import { waitForMotionToSettle } from "./motion-helpers";

export { waitForVisualFonts } from "./fonts-helper";
export { freezeVisibleVideosAtStart } from "./video-helpers";

export const waitForVisualStability = async (page: Page) => {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  // Article and error pages have no canvas, so no entrance to wait for.
  if ((await page.locator(".react-transform-component").count()) > 0) {
    await waitForCanvasEntrance(page);
  }
  await waitForMotionToSettle(page);
  await waitForVisibleImages(page);
  await waitForVisibleBags(page);
  await waitForMotionToSettle(page);
};

/**
 * The swag bag draws its CSS stand-in until its WebGL renderer has loaded
 * its maps and drawn a frame (`data-swag-bag` leaves "pending"). The two lay
 * the pile out differently, so a capture must not race them. Bags off screen
 * wait for intersection and are left alone.
 */
const waitForVisibleBags = (page: Page) =>
  page.waitForFunction(() =>
    [...document.querySelectorAll("[data-swag-bag]")].every((bag) => {
      const box = bag.getBoundingClientRect();
      const onScreen =
        box.bottom > 0 &&
        box.right > 0 &&
        box.top < window.innerHeight &&
        box.left < window.innerWidth;
      return !onScreen || bag.getAttribute("data-swag-bag") !== "pending";
    })
  );

const PNG_EXTENSION = /\.png$/u;

/**
 * One state of the page: its pixels, and its accessibility tree (roles,
 * names, text and states), which catches a lost label or a changed control
 * even where the pixels happen to agree.
 */
export const expectVisualSnapshot = async (
  page: Page,
  name: string,
  {
    mask = [],
    maxDiffPixels,
    threshold,
  }: {
    mask?: Locator[];
    /**
     * Only for states drawn by a live simulation stepped by frame timing,
     * with a comment saying why; everything else must match exactly.
     */
    maxDiffPixels?: number;
    threshold?: number;
  } = {}
) => {
  await waitForVisualStability(page);
  // Soft, so a changed state reports both its pixel and its tree differences.
  await expect.soft(page).toHaveScreenshot(name, {
    animations: "disabled",
    caret: "hide",
    mask,
    ...(maxDiffPixels === undefined ? {} : { maxDiffPixels }),
    ...(threshold === undefined ? {} : { threshold }),
  });
  await expect.soft(page.locator("body")).toMatchAriaSnapshot({
    name: name.replace(PNG_EXTENSION, ".aria.yml"),
  });
};
