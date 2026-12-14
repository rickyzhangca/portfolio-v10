import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import {
  DEFAULT_LAMP_CONFIG,
  LAMP_SETTING_BOUNDS,
  type LampConfig,
} from "@/lib/lamp-config";
import {
  DEFAULT_PAPER_PLANE_VARIANT,
  PAPER_PLANE_VARIANTS,
  type PaperPlaneVariant,
} from "@/lib/origami-plane-types";
import {
  NO_RENDER_OVERLAYS,
  RENDER_PASS_INDEX,
  type RenderOverlays,
  type RenderPass,
} from "@/lib/render-pass";

type CursorMode = "more-native" | "pointer-allowed";
type DeskBackground = "laminate" | "white-oak";

interface PlaygroundSettings {
  cursorMode: CursorMode;
  deskBackground: DeskBackground;
  lamp: LampConfig;
  overlays: RenderOverlays;
  plane: PaperPlaneVariant;
  shading: RenderPass;
}

export const DEFAULT_CURSOR_MODE: CursorMode = "more-native";

const DEFAULT_CHOICES: Omit<PlaygroundSettings, "lamp" | "overlays"> = {
  cursorMode: DEFAULT_CURSOR_MODE,
  deskBackground: "laminate",
  plane: DEFAULT_PAPER_PLANE_VARIANT,
  shading: "final",
};

const DEFAULT_SETTINGS: PlaygroundSettings = {
  ...DEFAULT_CHOICES,
  lamp: DEFAULT_LAMP_CONFIG,
  overlays: NO_RENDER_OVERLAYS,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const ownKeys = <T extends object>(defaults: T) =>
  Object.keys(defaults) as (keyof T & string)[];

const readFields = <T extends object>(
  stored: unknown,
  defaults: T,
  isValid: (key: keyof T, value: unknown) => boolean
): T => {
  if (!isRecord(stored)) {
    if (stored !== undefined) {
      console.warn("Ignoring malformed Playground settings");
    }
    return defaults;
  }
  const result = { ...defaults };
  for (const key of ownKeys(defaults)) {
    if (Object.hasOwn(stored, key)) {
      if (isValid(key, stored[key])) {
        Object.assign(result, { [key]: stored[key] });
      } else {
        console.warn(`Ignoring invalid Playground setting: ${key}`);
      }
    }
  }
  return result;
};

const decodeSettings = (stored: unknown): PlaygroundSettings => {
  if (!isRecord(stored)) {
    console.warn("Ignoring malformed Playground settings");
    return DEFAULT_SETTINGS;
  }
  const choices = readFields(stored, DEFAULT_CHOICES, (key, value) => {
    switch (key) {
      case "cursorMode":
        return value === "more-native" || value === "pointer-allowed";
      case "deskBackground":
        return value === "laminate" || value === "white-oak";
      case "plane":
        return PAPER_PLANE_VARIANTS.some((option) => option.value === value);
      case "shading":
        return (
          typeof value === "string" && Object.hasOwn(RENDER_PASS_INDEX, value)
        );
      default:
        return false;
    }
  });
  return {
    ...choices,
    lamp: readFields(stored.lamp, DEFAULT_LAMP_CONFIG, (key, value) => {
      const { min, max } = LAMP_SETTING_BOUNDS[key];
      return typeof value === "number" && value >= min && value <= max;
    }),
    overlays: readFields(
      stored.overlays,
      NO_RENDER_OVERLAYS,
      (_key, value) => typeof value === "boolean"
    ),
  };
};

const differingFields = <T extends object>(value: T, defaults: T) => {
  const overrides: Partial<T> = {};
  for (const key of ownKeys(defaults)) {
    if (value[key] !== defaults[key]) {
      overrides[key] = value[key];
    }
  }
  return overrides;
};

const getOverrides = ({ lamp, overlays, ...choices }: PlaygroundSettings) => ({
  ...differingFields(choices, DEFAULT_CHOICES),
  lamp: differingFields(lamp, DEFAULT_LAMP_CONFIG),
  overlays: differingFields(overlays, NO_RENDER_OVERLAYS),
});

const countOverrides = ({
  lamp,
  overlays,
  ...choices
}: ReturnType<typeof getOverrides>) =>
  Object.keys(lamp).length +
  Object.keys(overlays).length +
  Object.keys(choices).length;

const removeSettings = (key: string) => window.localStorage.removeItem(key);

// Restore on mount: the root's cursor attribute must hydrate with its static default.
const settingsAtom = atomWithStorage("playground-settings", DEFAULT_SETTINGS, {
  getItem(key, initialValue) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? initialValue : decodeSettings(JSON.parse(raw));
    } catch (error) {
      if (!(error instanceof DOMException || error instanceof SyntaxError)) {
        throw error;
      }
      console.warn("Could not read Playground settings", error);
      return initialValue;
    }
  },
  removeItem: removeSettings,
  setItem(key, value) {
    const overrides = getOverrides(value);
    try {
      if (countOverrides(overrides) === 0) {
        removeSettings(key);
      } else {
        window.localStorage.setItem(key, JSON.stringify(overrides));
      }
    } catch (error) {
      if (!(error instanceof DOMException)) {
        throw error;
      }
      console.warn("Could not save Playground settings", error);
    }
  },
});

const settingAtom = <K extends keyof PlaygroundSettings>(key: K) =>
  atom(
    (get) => get(settingsAtom)[key],
    (
      get,
      set,
      update:
        | PlaygroundSettings[K]
        | ((current: PlaygroundSettings[K]) => PlaygroundSettings[K])
    ) => {
      const settings = get(settingsAtom);
      const current = settings[key];
      const next = typeof update === "function" ? update(current) : update;
      if (next !== current) {
        set(settingsAtom, { ...settings, [key]: next });
      }
    }
  );

export const cursorModeAtom = settingAtom("cursorMode");
export const deskBackgroundAtom = settingAtom("deskBackground");
export const lampConfigAtom = settingAtom("lamp");
export const paperPlaneVariantAtom = settingAtom("plane");
export const renderOverlaysAtom = settingAtom("overlays");
export const renderPassAtom = settingAtom("shading");

/** Saved differences from the defaults, per group. */
export const playgroundOverridesAtom = atom((get) =>
  getOverrides(get(settingsAtom))
);
