import type { ReceiverQueryContext } from "./desk-proxies-evaluate";
import type { DeskProxy, ShadowOutline } from "./desk-proxies-types";

/** Test both pairs of edge normals: a rotated sheet's screen bounds can
 * overlap a neighbour even when there is daylight between the two. */
export const footprintsOverlap = (ctx: ReceiverQueryContext, p: DeskProxy) => {
  const { a, b, c, d } = ctx.linear;
  const dx = p.cx - ctx.rcx;
  const dy = p.cy - ctx.rcy;
  const overlaps = (x: number, y: number) => {
    const receiver =
      (Math.abs(a * x + b * y) * ctx.localWidth +
        Math.abs(c * x + d * y) * ctx.localHeight) /
      2;
    const caster =
      Math.abs(p.cosA * x + p.sinA * y) * p.halfW +
      Math.abs(p.cosA * y - p.sinA * x) * p.halfH;
    return Math.abs(dx * x + dy * y) < receiver + caster;
  };
  return (
    overlaps(d, -c) &&
    overlaps(-b, a) &&
    overlaps(p.cosA, p.sinA) &&
    overlaps(-p.sinA, p.cosA)
  );
};

/** Empty space beside a wing or wheel isn't an overlap. */
export const outlineOverlaps = (
  ctx: ReceiverQueryContext,
  proxy: DeskProxy,
  { spans }: ShadowOutline
) => {
  const horizontal = proxy.shape === "plane";
  const count = spans.length / 2;
  const slice = { ...proxy };
  for (let i = 0; i < count; i += 1) {
    const lo = spans[i * 2];
    const hi = spans[i * 2 + 1];
    if (hi <= lo) {
      continue;
    }
    const center = (lo + hi) / 2;
    const offset = (2 * i + 1) / count - 1;
    const x = proxy.halfW * (horizontal ? center : offset);
    const y = proxy.halfH * (horizontal ? offset : center);
    slice.cx = proxy.cx + x * proxy.cosA - y * proxy.sinA;
    slice.cy = proxy.cy + x * proxy.sinA + y * proxy.cosA;
    slice.halfW = proxy.halfW * (horizontal ? (hi - lo) / 2 : 1 / count);
    slice.halfH = proxy.halfH * (horizontal ? 1 / count : (hi - lo) / 2);
    if (footprintsOverlap(ctx, slice)) {
      return true;
    }
  }
  return false;
};

/** Reads the inline stacking z-index of a canvas item wrapper. */
export const readItemZIndex = (itemRoot: Element | null) => {
  if (!itemRoot) {
    return 0;
  }
  if (itemRoot instanceof HTMLElement && itemRoot.style.zIndex !== "") {
    return Number(itemRoot.style.zIndex) || 0;
  }
  const child = itemRoot.firstElementChild;
  if (child instanceof HTMLElement && child.style.zIndex !== "") {
    return Number(child.style.zIndex) || 0;
  }
  return 0;
};

/**
 * True when `caster` is painted visually above `receiver` on the desk:
 * higher canvas item zIndex, or equal zIndex and later in DOM order.
 */
export const isPaintedAbove = (
  casterItemRoot: Element | null,
  casterZIndex: number,
  receiverItemRoot: Element | null,
  receiverZIndex: number
) => {
  if (casterZIndex !== receiverZIndex) {
    return casterZIndex > receiverZIndex;
  }
  if (
    casterItemRoot &&
    receiverItemRoot &&
    casterItemRoot !== receiverItemRoot
  ) {
    return Boolean(
      // biome-ignore lint/suspicious/noBitwiseOperators: DOM compareDocumentPosition bitmask
      receiverItemRoot.compareDocumentPosition(casterItemRoot) &
        Node.DOCUMENT_POSITION_FOLLOWING
    );
  }
  return false;
};

export const readStackFrame = (element: Element | null) => {
  const frame = element?.closest<HTMLElement>("[data-repulsion-card-id]");
  if (!frame) {
    return null;
  }
  return { frame, zIndex: Number(frame.style.zIndex) || 0 };
};
