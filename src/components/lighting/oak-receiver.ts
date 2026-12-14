import { getFrameTransformCache } from "./desk-lamp";
import { followedCamera } from "./desk-proxies-state";
import { OAK_WIDTH } from "./desk-shadow-plane-casters";
import { screenBounds, screenLinear } from "./lamp-shadows";

// The first float is reserved for the folder hinge.
export const packOakReceiver = (
  data: Float32Array,
  offset: number,
  cover: HTMLElement | null,
  oak: boolean
) => {
  data[offset + 1] = oak && cover ? OAK_WIDTH : 0;
  if (!(oak && cover)) {
    return;
  }
  const cache = getFrameTransformCache();
  const box = screenBounds(cover, cache);
  const { a, b, c, d } = screenLinear(cover, cache);
  const { left, top, scale } = followedCamera;
  const span = Math.max(window.innerWidth, window.innerHeight, 1);
  data.set(
    [
      (box.left + box.width / 2 - left) / scale,
      (box.top + box.height / 2 - top) / scale,
      a / scale,
      b / scale,
      c / scale,
      d / scale,
      (left - window.innerWidth / 2) / span + 0.5,
      (top - window.innerHeight / 2) / span + 0.5,
      scale / span,
      0,
    ],
    offset + 2
  );
};
