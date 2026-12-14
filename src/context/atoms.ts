import { atom } from "jotai";
import { atomWithStorage, createJSONStorage } from "jotai/utils";
import {
  COLOR_SCHEME_STORAGE_KEY,
  type ColorScheme,
  isColorScheme,
} from "@/lib/color-scheme";
import { DEFAULT_FAN_CONFIG, type FanConfig } from "@/lib/fan";
import type { LightingMode } from "@/lib/lamp-config";
import {
  DEFAULT_REPULSION_CONFIG,
  type RepulsionConfig,
} from "@/lib/repulsion";
import type { Position } from "@/types/canvas";

export {
  cursorModeAtom,
  DEFAULT_CURSOR_MODE,
  deskBackgroundAtom,
  lampConfigAtom,
  paperPlaneVariantAtom,
  renderOverlaysAtom,
  renderPassAtom,
} from "./playground-settings";

export const repulsionConfigAtom = atom<RepulsionConfig>({
  ...DEFAULT_REPULSION_CONFIG,
});

export const fanConfigAtom = atom<FanConfig>({
  ...DEFAULT_FAN_CONFIG,
});

// jotai's default reads `window.localStorage` inside a try, so prerendering on
// a Node without a global `localStorage` (22, as Cloudflare Pages builds use)
// falls back to the initial value instead of throwing at module load.
const colorSchemeStorage = createJSONStorage<ColorScheme>();

/**
 * Auto, light or dark, kept across visits. Under the lamp, light is the lit
 * desk and dark is Nocturne; auto follows the system's preference.
 */
export const colorSchemeAtom = atomWithStorage<ColorScheme>(
  COLOR_SCHEME_STORAGE_KEY,
  "auto",
  {
    ...colorSchemeStorage,
    getItem: (key, initialValue) => {
      const stored = colorSchemeStorage.getItem(key, initialValue);
      return isColorScheme(stored) ? stored : initialValue;
    },
  },
  { getOnInit: true }
);

/** Active WebGPU lighting mode: plain daylight ("off"), cursor desk lamp ("lamp"), or Nocturne backlit dark mode ("nocturne"). */
export const lightingModeAtom = atom<LightingMode>("off");

/** Whether WebGPU studio lighting (Desk Lamp or Nocturne) is switched on. */
export const deskLampAtom = atom(
  (get) => get(lightingModeAtom) !== "off",
  (get, set, next: boolean | ((prev: boolean) => boolean)) => {
    const current = get(lightingModeAtom) !== "off";
    const resolved = typeof next === "function" ? next(current) : next;
    set(lightingModeAtom, resolved ? "lamp" : "off");
  }
);

/** Selected playground panel, retained across opens for this page session. */
export const playgroundTabAtom = atom<"lighting" | "render" | "variants">(
  "lighting"
);

export type PlaneClearance =
  | {
      kind: "hover";
      offsets: ReadonlyMap<string, Position>;
    }
  | {
      centerOffset: Position;
      itemId: string;
      kind: "morph";
      offsets: ReadonlyMap<string, Position>;
    }
  | null;

/** Temporary desk clearance driven by paper-plane hover (blockers only) or variant refold. */
export const planeClearanceAtom = atom<PlaneClearance>(null);
