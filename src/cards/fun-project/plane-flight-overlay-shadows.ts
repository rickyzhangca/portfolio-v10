import {
  type LocalShadowProxy,
  queryReceiverProxies,
} from "@/components/lighting/desk-proxies";
import { IDENTITY_LINEAR, NO_SHADOWS } from "./plane-flight-overlay-support";

/** The desk plane's own receiver height above its resting pose, local px. */
const RESTING_RECEIVER_Z = 28;

interface LandingShadowOptions {
  /** 0 high in the air, 1 resting on the desk. */
  deskWeight: number;
  element: HTMLElement | null;
  lamp: { x: number; y: number };
  lampZ: number;
  nocturne: number;
  planeZ: number;
  scale: number;
}

/**
 * Shadows the cards painted above the desk plane cast onto it, in the
 * overlay's viewport px. The desk plane draws them once it takes over, so
 * without them the plane darkened at the handoff, well after touching down.
 * They fade in with `deskWeight` as the plane comes down among the cards.
 */
export const queryFlightReceiverShadows = ({
  deskWeight,
  element,
  lamp,
  lampZ,
  nocturne,
  planeZ,
  scale,
}: LandingShadowOptions): readonly LocalShadowProxy[] => {
  if (!element || deskWeight <= 0.001) {
    return NO_SHADOWS;
  }
  const rect = element.getBoundingClientRect();
  if (rect.width <= 1 || rect.height <= 1) {
    return NO_SHADOWS;
  }
  const { proxies } = queryReceiverProxies(
    element,
    Math.max(0, planeZ) + RESTING_RECEIVER_Z * scale,
    rect.width,
    rect.height,
    IDENTITY_LINEAR,
    rect,
    1,
    lamp,
    lampZ,
    undefined,
    1.6 + nocturne * 2.2
  );
  if (proxies.length === 0) {
    return NO_SHADOWS;
  }
  return proxies.map((proxy) => ({
    ...proxy,
    cx: proxy.cx + rect.left,
    cy: proxy.cy + rect.top,
    depthOpacity: proxy.depthOpacity * deskWeight,
  }));
};
