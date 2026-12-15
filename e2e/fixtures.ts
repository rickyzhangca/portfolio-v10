import { test as base, expect, type Page } from "@playwright/test";

/**
 * A script bundle's name in a stack frame, without its content hash
 * (`/assets/app-desktop-C66O2hZF.js:2:63742` gives `app-desktop`).
 */
const BUNDLE_NAME = /\/assets\/([\w.]+(?:-[a-z][\w.]*)*?)(?:-[\w-]{8})?\.js:/u;

interface E2EOptions {
  enableLamp: boolean;
}

export const test = base.extend<E2EOptions>({
  enableLamp: [false, { option: true }],
  page: async ({ baseURL, enableLamp, page }, use) => {
    if (!baseURL) {
      throw new Error("E2E tests require a configured baseURL");
    }

    const appOrigin = new URL(baseURL).origin;
    await page.addInitScript(
      ({ bundleName, keepLamp }) => {
        // The desk lamp switches on wherever WebGPU works, and hosted runners
        // differ in GPU support. Hide WebGPU so every run gets the DOM shading.
        if (!keepLamp) {
          Reflect.deleteProperty(Navigator.prototype, "gpu");
        }

        // One seeded stream per script bundle: a draw that lands before or
        // after a lazy chunk loads (the page's inline script, entry.client)
        // must not shift the chunk's own sequence, such as the swag shuffle.
        const bundle = new RegExp(bundleName, "u");
        const seeds = new Map<string, number>();
        Math.random = () => {
          const caller =
            (new Error("random caller").stack ?? "").split("\n")[2] ?? "";
          const key = bundle.exec(caller)?.[1] ?? "page";
          let seed = seeds.get(key);
          if (seed === undefined) {
            seed = 0x7a_4d_13_5b;
            for (const char of key) {
              seed = (seed * 31 + char.charCodeAt(0)) % 2_147_483_647;
            }
          }
          seed = (seed * 48_271) % 2_147_483_647 || 1;
          seeds.set(key, seed);
          return (seed - 1) / 2_147_483_646;
        };

        const trackedWindow = window as Window & {
          __e2eVisualMutationCount?: number;
        };
        trackedWindow.__e2eVisualMutationCount = 0;
        const observer = new MutationObserver((records) => {
          if (
            records.some(
              (record) =>
                record.type === "childList" || record.attributeName === "style"
            )
          ) {
            trackedWindow.__e2eVisualMutationCount =
              (trackedWindow.__e2eVisualMutationCount ?? 0) + 1;
          }
        });
        // WebKit can run init scripts before the root element exists.
        observer.observe(document.documentElement ?? document, {
          attributeFilter: ["style"],
          attributes: true,
          childList: true,
          subtree: true,
        });
      },
      { bundleName: BUNDLE_NAME.source, keepLamp: enableLamp }
    );

    await page.route("**/*", async (route) => {
      const requestUrl = new URL(route.request().url());
      if (requestUrl.origin === appOrigin) {
        await route.continue();
        return;
      }

      await route.abort("blockedbyclient");
    });

    await use(page);
  },
});

/**
 * The canvas holds its first view hidden, then plays a short entrance in
 * which every item rises and tilts into place. Geometry read before it ends
 * is mid-flight; the container drops `data-entrance` once it has settled.
 */
export const waitForCanvasEntrance = async (page: Page) => {
  await expect(page.locator(".react-transform-component")).toBeAttached();
  // Headless Chromium without a GPU draws WebGL in software, and the swag
  // bag's first frames then hold the main thread for ~3s, so the entrance
  // ends ~5s after load: right at the default timeout, which failed about
  // half the canvas specs at random.
  await expect(page.locator("[data-entrance]")).toHaveCount(0, {
    timeout: 15_000,
  });
};
