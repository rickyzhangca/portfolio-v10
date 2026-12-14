import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

// The plane's rotated 416 × 232 box is mostly empty desk: only the paper
// itself (this variant's silhouette) may lift it or take a click.
test("the paper plane reacts only over its paper", async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.includes("desktop"), "Desktop desk toy");
  await page.goto("/");
  await waitForCanvasEntrance(page);

  const button = page.getByRole("button", { name: "Toggle fun projects" });
  const plane = button.locator("[data-paper-plane]");
  const hit = button.locator("[data-paper-plane-hit]");
  const clipPath = () =>
    hit.evaluate((element) => getComputedStyle(element).clipPath);
  const box = await button.boundingBox();
  const planeBox = await plane.boundingBox();
  if (!(box && planeBox)) {
    throw new Error("Paper plane has no rendered bounds");
  }
  const resting = await clipPath();

  // Inside the button's rectangle, but beside the paper.
  await page.mouse.move(box.x + 12, box.y + 12);
  const corner = await page.evaluate(
    ([x, y]) =>
      Boolean(document.elementFromPoint(x, y)?.closest("[data-paper-plane]")),
    [box.x + 12, box.y + 12]
  );
  expect(corner).toBe(false);
  expect(await clipPath()).toBe(resting);

  // Over the paper's middle.
  await page.mouse.move(
    planeBox.x + planeBox.width / 2,
    planeBox.y + planeBox.height / 2
  );
  await expect.poll(clipPath).not.toBe(resting);
});

test("hovering a covered paper plane nudges only overlapping blockers aside", async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.includes("desktop"), "Desktop desk toy");
  await page.goto("/");
  await waitForCanvasEntrance(page);

  const plane = page.locator("[data-paper-plane]");
  const mintlify = page.getByRole("button", { name: "Toggle Mintlify" });
  const about = page.getByRole("button", { name: "Open about" });
  const github = page.getByRole("button", { name: "Toggle GitHub" });
  const pb = await plane.boundingBox();
  const mb = await mintlify.boundingBox();
  const ab = await about.boundingBox();
  if (!(pb && mb && ab)) {
    throw new Error("Missing plane or blocker bounds");
  }

  const drag = async (
    fromX: number,
    fromY: number,
    toX: number,
    toY: number
  ) => {
    await page.mouse.move(fromX, fromY);
    await page.mouse.down();
    await page.mouse.move(toX, toY, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(200);
  };
  await drag(mb.x + 80, mb.y + 80, pb.x + 110, pb.y + 110);
  await drag(ab.x + 100, ab.y + 100, pb.x + 320, pb.y + 300);
  await page.mouse.move(30, 30);
  await page.waitForTimeout(250);

  const restMint = await mintlify.boundingBox();
  const restAbout = await about.boundingBox();
  const restGithub = await github.boundingBox();
  const exposed = await page.evaluate(() => {
    const el = document.querySelector("[data-paper-plane]");
    const rect = el?.getBoundingClientRect();
    if (!rect) {
      return null;
    }
    for (let rx = 0.2; rx <= 0.85; rx += 0.05) {
      for (let ry = 0.2; ry <= 0.85; ry += 0.05) {
        const x = rect.left + rect.width * rx;
        const y = rect.top + rect.height * ry;
        if (document.elementFromPoint(x, y)?.closest("[data-paper-plane]")) {
          return { x, y };
        }
      }
    }
    return null;
  });
  if (!(restMint && restAbout && restGithub && exposed)) {
    throw new Error("Missing resting bounds or exposed plane point");
  }

  await page.mouse.move(exposed.x, exposed.y);
  await expect
    .poll(async () => ((await mintlify.boundingBox())?.x ?? 0) - restMint.x)
    .toBeLessThan(-40);
  await expect
    .poll(async () => {
      const b = await about.boundingBox();
      return Math.hypot((b?.x ?? 0) - restAbout.x, (b?.y ?? 0) - restAbout.y);
    })
    .toBeGreaterThan(20);
  const githubNow = await github.boundingBox();
  expect(githubNow?.x).toBeCloseTo(restGithub.x, 1);
  expect(githubNow?.y).toBeCloseTo(restGithub.y, 1);

  await page.mouse.move(30, 30);
  await expect
    .poll(async () =>
      Math.abs(((await mintlify.boundingBox())?.x ?? 0) - restMint.x)
    )
    .toBeLessThan(2);
});
