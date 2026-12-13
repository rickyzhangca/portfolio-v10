import { BAG_WIDTH } from "@/lib/swag-bag";
import { choosePixelScale, ZOOM_SETTLE_MS } from "./swag-bag-controller-config";

export function createBagViewport(
  root: HTMLElement,
  sharpen: (scale: number, wake: () => void) => void,
  wake: () => void
) {
  let pixelScale = 0;
  const measure = () => {
    const rect = root.getBoundingClientRect();
    return { rect, scale: rect.width > 0 ? rect.width / BAG_WIDTH : 1 };
  };
  const pickPixelScale = (scale: number) => {
    pixelScale = choosePixelScale(pixelScale, scale);
    sharpen(pixelScale, wake);
    return pixelScale;
  };

  // A zoom changes how many device px the bag covers: redraw once it settles.
  let zoomTimer = 0;
  const handleWheel = () => {
    window.clearTimeout(zoomTimer);
    zoomTimer = window.setTimeout(() => {
      const before = pixelScale;
      if (pickPixelScale(measure().scale) !== before) {
        wake();
      }
    }, ZOOM_SETTLE_MS);
  };
  const watch = (onVisible: () => void) => {
    const visibility =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
              onVisible();
            }
          });
    visibility?.observe(root);
    window.addEventListener("wheel", handleWheel, { passive: true });
    return () => {
      window.clearTimeout(zoomTimer);
      visibility?.disconnect();
      window.removeEventListener("wheel", handleWheel);
    };
  };
  return { measure, pickPixelScale, watch };
}
