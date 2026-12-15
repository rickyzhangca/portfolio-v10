/** Up to four elevated neighbor proxies cast onto any single lit surface. */
export const MAX_RECEIVER_PROXIES = 4;

export const OUTLINE_SLICES = 32;
export const PROXY_FLOATS = 12;

/** Normalized lower/upper edges along successive slices of the tight box. */
export interface ShadowOutline {
  cx: number;
  cy: number;
  /** Omit for a silhouette sampled across the entire element. */
  halfH?: number;
  halfW?: number;
  key: string;
  spans: Float32Array;
}

export const RECEIVER_HEADER_FLOATS = MAX_RECEIVER_PROXIES * PROXY_FLOATS;
export const SHADOW_PAIRS = (MAX_RECEIVER_PROXIES * OUTLINE_SLICES) / 2;
export const RECEIVER_PROXIES_FLOATS =
  RECEIVER_HEADER_FLOATS + SHADOW_PAIRS * 4;

/**
 * Optional hex colour attribute on DOM casters (e.g. `data-lamp-caustic="#10b981"`)
 * used by DeskShadowPlane to project transmitted backlit caustics onto the dark
 * obsidian desk in Nocturne mode.
 */
export const LAMP_CAUSTIC_ATTRIBUTE = "data-lamp-caustic";

/** Default emerald caustic tint for frosted-glass casters (`#10b981`). */
export const DEFAULT_GLASS_CAUSTIC = [16 / 255, 185 / 255, 129 / 255] as const;

export const HEX_SHORT_PATTERN = /^#([0-9a-f]{3})$/iu;

export const HEX_FULL_PATTERN = /^#([0-9a-f]{6})$/iu;

/**
 * Parses a hex colour (`#rgb` or `#rrggbb`) or normalized RGB tuple (`0..1`)
 * into a clamped `[r, g, b]` tuple in `0..1`, or `null` when absent/invalid.
 */
export const parseCausticColor = (
  value: string | readonly [number, number, number] | null | undefined
): readonly [number, number, number] | null => {
  if (!value) {
    return null;
  }
  if (typeof value !== "string") {
    const [r, g, b] = value;
    if (!(Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b))) {
      return null;
    }
    return [
      Math.min(Math.max(r, 0), 1),
      Math.min(Math.max(g, 0), 1),
      Math.min(Math.max(b, 0), 1),
    ];
  }
  const trimmed = value.trim();
  const full = HEX_FULL_PATTERN.exec(trimmed);
  if (full?.[1]) {
    const [, hex] = full;
    return [
      Number.parseInt(hex.slice(0, 2), 16) / 255,
      Number.parseInt(hex.slice(2, 4), 16) / 255,
      Number.parseInt(hex.slice(4, 6), 16) / 255,
    ];
  }
  const short = HEX_SHORT_PATTERN.exec(trimmed);
  if (short?.[1]) {
    const [, shortHex] = short;
    const [r = "0", g = "0", b = "0"] = shortHex;
    return [
      Number.parseInt(r + r, 16) / 255,
      Number.parseInt(g + g, 16) / 255,
      Number.parseInt(b + b, 16) / 255,
    ];
  }
  return null;
};

export type DeskCasterKind = "box" | "circle" | "folder" | "car" | "plane";

export const SHAPE_CODE: Record<DeskCasterKind, number> = {
  box: 0,
  car: 2,
  circle: 0,
  folder: 1,
  plane: 3,
};

/** Registered by self-lit 3D WebGPU cards (DeLorean, ID-1, the badge, etc.). */
export interface DeskCasterState {
  /** Height of the caster's bottom face above z = 0, in local px. */
  bottomZ: number;
  /** Optional backlit caustic tint (`#rrggbb` or normalized `[r, g, b]`) for Nocturne desk caustics. */
  caustic?: readonly [number, number, number] | string;
  /** Shadow opacity multiplier (1 default). */
  depth?: number;
  /** True for frosted-glass casters that transmit tinted light and rim caustics. */
  glass?: boolean;
  /** Optional symmetric inset inside the element bounds, in local px. */
  insetX?: number;
  insetY?: number;
  outline?: ShadowOutline;
  /** True when DeskShadowPlane should draw this caster's z = 0 shadow. */
  planeOwned: boolean;
  /** Corner radius in local px (use half width for circles). */
  radius: number;
  /** Resting topZ in local px (used for contact shadow spread). */
  restZ?: number;
  /** Independent of the lamp flare multiplier, e.g. a plane lifting away. */
  shadowOpacity?: number;
  shape: DeskCasterKind;
  /** Height of the caster's top surface above z = 0, in local px. */
  topZ: number;
}

/** One visible caster on the desk for the current lamp frame, in screen px. */
export interface DeskProxy {
  bottomZ: number;
  /** Normalized blue channel (0..1) of optional Nocturne backlit caustic tint. */
  causticB?: number;
  /** Normalized green channel (0..1) of optional Nocturne backlit caustic tint. */
  causticG?: number;
  /** Normalized red channel (0..1) of optional Nocturne backlit caustic tint. */
  causticR?: number;
  cosA: number;
  cx: number;
  cy: number;
  depth: number;
  element: HTMLElement;
  /** Extra lift above resting height, in screen px (fades contact shadow). */
  extraLift: number;
  /** True for frosted-glass casters (default false). */
  glass?: boolean;
  halfH: number;
  halfW: number;
  itemRoot: Element | null;
  opacity: number;
  outline?: ShadowOutline;
  paper?: boolean;
  /** A desk-plane copy of another proxy's shadow; receivers skip it. */
  planeOnly?: boolean;
  planeOwned: boolean;
  radius: number;
  shape: DeskCasterKind;
  sinA: number;
  topZ: number;
  /** Only overlapping footprints need visual paint order. */
  zIndex: number;
}

/** A neighbor caster transformed into a receiver's untransformed local px. */
export interface LocalShadowProxy {
  bottomZ: number;
  bounce?: readonly [number, number, number];
  cosA: number;
  cx: number;
  cy: number;
  depthOpacity: number;
  halfH: number;
  halfW: number;
  material: "glass" | "opaque" | "paper";
  outline?: ShadowOutline;
  radius: number;
  shapeCode: number;
  sinA: number;
  topZ: number;
}

export interface ReceiverShadowQuery {
  /** True while at least one overlapping caster is still fading in from entrance. */
  entrancePending?: boolean;
  key: string;
  proxies: LocalShadowProxy[];
}

export const EMPTY_RECEIVER_SHADOWS: ReceiverShadowQuery = {
  key: "",
  proxies: [],
};
