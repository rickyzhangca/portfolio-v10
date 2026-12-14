import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";
import {
  ARTICLE_BODY_MODULE_PATTERN,
  expandWriting,
} from "./writing-paper-support";

test("About clears Resume before opening and Resume lands on top", async ({
  page,
  isMobile,
  browserName,
}) => {
  test.skip(isMobile || browserName !== "chromium", "Samples desktop motion");
  await page.goto("/");
  await waitForCanvasEntrance(page);
  const resume = page.locator('[data-card-item-id="resume-item"]');
  const about = page.locator('[aria-label="Open about"]');
  const left = () => about.evaluate((el) => el.getBoundingClientRect().left);
  const start = await left();
  const paper = resume.locator("[data-paper-frame]");
  const box = await paper.evaluate((el) => el.getBoundingClientRect().toJSON());
  expect(start).toBeLessThan(box.right);
  const layer = await resume.evaluate((el) => el.style.zIndex);
  await page.mouse.move(box.left + 50, box.top + 50);
  await page.mouse.down();
  await expect(resume).toHaveCSS("z-index", layer);
  await about.evaluate((el) => {
    const observer = new MutationObserver(() => {
      if (document.querySelector('[role="dialog"]')) {
        observer.disconnect();
        el.setAttribute("data-x", String(el.getBoundingClientRect().left));
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toBeVisible();
  const x = await about.getAttribute("data-x");
  expect(Number(x)).toBeGreaterThanOrEqual(box.right);
  await expect(page.locator("[data-desk-covered]")).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(left).toBeCloseTo(start, 1);
  await paper.click({ position: { x: box.width - 12, y: 90 }, trial: true });
});

for (const kind of ["about", "resume", "writing"] as const) {
  test(`${kind} stays open when text selection ends outside the paper`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Requires a mouse text-selection gesture");
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (kind === "writing") {
      const { first } = await expandWriting(page);
      await first.press("Enter");
    } else {
      await page.goto("/");
      await waitForCanvasEntrance(page);
      await page
        .getByRole("button", { exact: true, name: `Open ${kind}` })
        .press("Enter");
    }
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const paragraph = dialog.locator("article p").first();
    await expect(paragraph).toHaveCSS("cursor", "auto");
    const readerLink = dialog.locator("article a[href]").first();
    await expect(readerLink).toHaveCSS("cursor", "default");
    const start = await paragraph.evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const text = walker.nextNode();
      if (!text || (text.textContent?.length ?? 0) < 3) {
        throw new Error("Reader paragraph has no selectable text");
      }
      const range = document.createRange();
      range.setStart(text, 2);
      range.setEnd(text, 3);
      const bounds = range.getBoundingClientRect();
      return { x: bounds.x, y: bounds.y + bounds.height / 2 };
    });
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(5, start.y, { steps: 10 });
    await page.mouse.up();

    await expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      await page.evaluate(() => window.getSelection()?.toString().length ?? 0)
    ).toBeGreaterThan(0);

    await page.mouse.click(5, start.y);
    await expect(dialog).toHaveCount(0);
    if (kind === "writing") {
      await expect(page).toHaveURL("/");
    }
  });
}

test("bounded previews stay on the card without loading full MDX", async ({
  page,
}) => {
  const requests: { type: string; pathname: string }[] = [];
  page.on("request", (request) => {
    requests.push({
      pathname: new URL(request.url()).pathname,
      type: request.resourceType(),
    });
  });
  await expandWriting(page);
  const card = page.locator('a[href="/writing/en/verification-asymmetry"]');
  await expect(card).toBeVisible();
  await expect(card).toContainText("My first job was designing the UI");
  expect(
    requests.filter(
      (request) =>
        request.type === "script" &&
        ARTICLE_BODY_MODULE_PATTERN.test(request.pathname)
    )
  ).toHaveLength(0);
});

test("closing and immediately opening a sibling keeps both projections and the folder usable", async ({
  browserName,
  page,
  isMobile,
}) => {
  const { first, folder } = await expandWriting(page);
  await first.press("Enter");
  const firstDialog = page.getByRole("dialog", {
    exact: true,
    name: "Ephemeral Design",
  });
  await expect(firstDialog.locator("[data-paper-content]")).toHaveCSS(
    "overflow",
    "visible"
  );
  await firstDialog.getByRole("button", { name: "Close reader" }).click();
  await expect(page).toHaveURL("/");
  const next = page.getByRole("link", {
    exact: true,
    name: "Read Verification asymmetry",
  });
  // Hosted WebKit and Firefox move the card several pixels per frame, so a
  // click aimed at it can land on the canvas and collapse the folder.
  if (isMobile || browserName !== "chromium") {
    await next.press("Enter");
  } else {
    // Wait for the returning card to enter the viewport, not for it to settle.
    await expect(next).toBeInViewport();
    const exitingDialog = page.locator('[role="dialog"]');
    await expect(exitingDialog).toHaveCount(1);
    await expect(exitingDialog).toHaveCSS("pointer-events", "none");
    // Bypass only the stability wait, exercising a pointer during the old exit.
    await next.click({ force: true });
  }
  const nextDialog = page.getByRole("dialog", {
    exact: true,
    name: "Verification asymmetry",
  });
  await expect(nextDialog).toBeVisible();
  await expect(nextDialog.locator("[data-paper-content]")).toHaveCSS(
    "overflow",
    "visible"
  );
  await expect(nextDialog.locator("[data-paper-content]")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(nextDialog).toHaveCount(0);
  await expect(folder).toHaveAttribute("aria-expanded", "true");
  await expect(next).toBeFocused();
});

test("reduced motion keeps the inset without trapping or clipping the reader", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { first, folder } = await expandWriting(page);
  await first.press("Enter");
  const dialog = page.getByRole("dialog", {
    exact: true,
    name: "Ephemeral Design",
  });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("[data-paper-surface]")).toHaveCSS(
    "transform",
    "none"
  );
  await expect(dialog.locator("[data-paper-content]")).toHaveCSS(
    "transform",
    "none"
  );
  await expect(dialog.locator("[data-reader-viewport]")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(folder).toHaveAttribute("aria-expanded", "true");
  await expect(first).toBeFocused();
});
