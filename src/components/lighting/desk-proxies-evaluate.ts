import type { Linear2D } from "@/lib/lamp-shadow";
import {
  footprintsOverlap,
  isPaintedAbove,
  outlineOverlaps,
  readStackFrame,
} from "./desk-proxies-order";
import {
  type DeskProxy,
  type LocalShadowProxy,
  SHAPE_CODE,
} from "./desk-proxies-types";

export interface ReceiverQueryContext {
  det: number;
  element: HTMLElement;
  entranceAlpha: ((itemRoot: Element | null) => number) | undefined;
  entrancePending: boolean;
  invScale: number;
  itemRoot: Element | null;
  lamp: { x: number; y: number };
  lampHeightPx: number;
  linear: Linear2D;
  localHeight: number;
  localWidth: number;
  maxReachMultiplier: number;
  rcx: number;
  rcy: number;
  receiverStackFrame: ReturnType<typeof readStackFrame> | undefined;
  receiverTopZ: number;
  receiverZIndex: number;
  rect: DOMRect;
  screenScale: number;
}

export const evaluateReceiverProxy = (
  ctx: ReceiverQueryContext,
  proxy: DeskProxy
): { proxy: LocalShadowProxy; score: number } | null => {
  const {
    det,
    element,
    entranceAlpha,
    invScale,
    itemRoot,
    lamp,
    lampHeightPx,
    linear,
    localHeight,
    localWidth,
    maxReachMultiplier,
    rcx,
    rcy,
    receiverTopZ,
    receiverZIndex,
    rect,
    screenScale,
  } = ctx;
  if (proxy.opacity <= 0.005 || proxy.planeOnly || proxy.element === element) {
    return null;
  }
  if (proxy.element.contains(element) || element.contains(proxy.element)) {
    return null;
  }
  const isIntraStack = itemRoot !== null && proxy.itemRoot === itemRoot;
  const overlaps = isIntraStack || footprintsOverlap(ctx, proxy);
  if (isIntraStack) {
    if (ctx.receiverStackFrame === undefined) {
      ctx.receiverStackFrame = readStackFrame(element);
    }
    const proxyStackFrame = readStackFrame(proxy.element);
    if (
      !(
        ctx.receiverStackFrame &&
        proxyStackFrame &&
        proxyStackFrame.frame !== ctx.receiverStackFrame.frame &&
        proxyStackFrame.zIndex > ctx.receiverStackFrame.zIndex
      )
    ) {
      return null;
    }
  } else if (proxy.outline) {
    // Above the receiver, the object's own canvas already paints its exact
    // shadow over it. Only a neighbouring surface in front needs a replica.
    if (
      isPaintedAbove(proxy.itemRoot, proxy.zIndex, itemRoot, receiverZIndex) ||
      proxy.topZ <= receiverTopZ + 0.5 * screenScale ||
      (overlaps && outlineOverlaps(ctx, proxy, proxy.outline))
    ) {
      return null;
    }
  } else if (
    overlaps
      ? !isPaintedAbove(proxy.itemRoot, proxy.zIndex, itemRoot, receiverZIndex)
      : proxy.topZ <= receiverTopZ + 0.5 * screenScale
  ) {
    return null;
  }
  // Only a sheet actually lying on a surface inherits its elevation.
  const gap = proxy.paper ? 0.2 : 1.5;
  const thickness = proxy.paper ? 0.8 : 2;
  let effectiveBottomZ = proxy.bottomZ;
  let effectiveTopZ = proxy.topZ;
  if (overlaps && !proxy.outline) {
    const base = receiverTopZ + gap * screenScale;
    effectiveBottomZ =
      isIntraStack && proxy.shape === "folder"
        ? base
        : Math.max(proxy.bottomZ, base);
    effectiveTopZ = Math.max(proxy.topZ, base + thickness * screenScale);
  }
  const dz = effectiveTopZ - receiverTopZ;

  const awayX = proxy.cx - lamp.x;
  const awayY = proxy.cy - lamp.y;
  const dist = Math.hypot(awayX, awayY);
  const reach = Math.min(
    dist * (dz / Math.max(lampHeightPx - effectiveTopZ, 1)),
    dz * maxReachMultiplier
  );
  const dirX = dist > 0.001 ? awayX / dist : 0;
  const dirY = dist > 0.001 ? awayY / dist : 0;
  const blur = 1.5 + dz * 0.45 + reach * 0.15;
  const margin = blur * 2.6 + 8;

  const extX =
    Math.abs(proxy.cosA) * proxy.halfW + Math.abs(proxy.sinA) * proxy.halfH;
  const extY =
    Math.abs(proxy.sinA) * proxy.halfW + Math.abs(proxy.cosA) * proxy.halfH;

  const endX = proxy.cx + dirX * reach;
  const endY = proxy.cy + dirY * reach;
  const minX = Math.min(proxy.cx, endX) - extX - margin;
  const maxX = Math.max(proxy.cx, endX) + extX + margin;
  const minY = Math.min(proxy.cy, endY) - extY - margin;
  const maxY = Math.max(proxy.cy, endY) + extY + margin;

  if (
    maxX < rect.left ||
    minX > rect.right ||
    maxY < rect.top ||
    minY > rect.bottom
  ) {
    return null;
  }

  const alphaScale =
    !isIntraStack && entranceAlpha ? entranceAlpha(proxy.itemRoot) : 1;
  if (alphaScale < 1) {
    ctx.entrancePending = true;
  }
  if (alphaScale <= 0.005) {
    return null;
  }

  const dx = proxy.cx - rcx;
  const dy = proxy.cy - rcy;
  const lx = localWidth / 2 + (linear.d * dx - linear.c * dy) / det;
  const ly = localHeight / 2 + (-linear.b * dx + linear.a * dy) / det;

  const ux = (linear.d * proxy.cosA - linear.c * proxy.sinA) / det;
  const uy = (-linear.b * proxy.cosA + linear.a * proxy.sinA) / det;
  const uLen = Math.hypot(ux, uy) || 1;

  const overlapW = Math.min(maxX, rect.right) - Math.max(minX, rect.left);
  const overlapH = Math.min(maxY, rect.bottom) - Math.max(minY, rect.top);
  const effectiveOpacity = proxy.opacity * alphaScale;
  const score = overlapW * overlapH * effectiveOpacity * proxy.depth;
  const stock = proxy.paper ? "paper" : "opaque";
  const { causticR, causticG, causticB } = proxy;
  const bounce =
    !(isIntraStack || proxy.glass) &&
    proxy.shape === "folder" &&
    causticR !== undefined &&
    causticG !== undefined &&
    causticB !== undefined
      ? ([causticR, causticG, causticB] as const)
      : undefined;

  return {
    proxy: {
      bottomZ: effectiveBottomZ * invScale,
      bounce,
      cosA: ux / uLen,
      cx: lx,
      cy: ly,
      depthOpacity: effectiveOpacity * proxy.depth,
      halfH: proxy.halfH * invScale,
      halfW: proxy.halfW * invScale,
      material: proxy.glass ? "glass" : stock,
      outline: proxy.outline,
      radius: proxy.radius * invScale,
      shapeCode: SHAPE_CODE[proxy.shape],
      sinA: uy / uLen,
      topZ: effectiveTopZ * invScale,
    },
    score,
  };
};
