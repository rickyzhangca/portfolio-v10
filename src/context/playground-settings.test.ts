import { createStore } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import {
  cursorModeAtom,
  deskBackgroundAtom,
  lampConfigAtom,
  paperPlaneVariantAtom,
  playgroundOverrideCountAtom,
  renderOverlaysAtom,
  renderPassAtom,
} from "./playground-settings";

const STORAGE_KEY = "playground-settings";

afterEach(() => {
  localStorage.removeItem(STORAGE_KEY);
  vi.restoreAllMocks();
});

it("restores both rigs and all override groups into a fresh store", () => {
  const store = createStore();
  const config = {
    ...DEFAULT_LAMP_CONFIG,
    heightPx: 300,
    nocturneAngleDeg: 359,
  };
  store.set(lampConfigAtom, config);
  store.set(renderPassAtom, "clay");
  store.set(renderOverlaysAtom, (value) => ({
    ...value,
    proxies: true,
    rig: true,
  }));
  store.set(cursorModeAtom, "pointer-allowed");
  store.set(paperPlaneVariantAtom, "basic-dart");
  store.set(deskBackgroundAtom, "white-oak");

  const restored = createStore();
  const unsubscribe = restored.sub(
    playgroundOverrideCountAtom,
    () => undefined
  );
  expect(restored.get(playgroundOverrideCountAtom)).toBe(8);
  expect(restored.get(lampConfigAtom)).toEqual(config);
  expect(restored.get(renderPassAtom)).toBe("clay");
  expect(restored.get(renderOverlaysAtom)).toMatchObject({
    proxies: true,
    rig: true,
  });
  expect(restored.get(cursorModeAtom)).toBe("pointer-allowed");
  expect(restored.get(paperPlaneVariantAtom)).toBe("basic-dart");
  expect(restored.get(deskBackgroundAtom)).toBe("white-oak");
  unsubscribe();
});

it("keeps valid saved fields while falling back for out-of-range or unknown values", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      lamp: { kelvin: 5100, poolRadiusPx: -10 },
      overlays: { rig: true, proxies: "false" },
      plane: "unknown",
      shading: "toString",
    })
  );
  const store = createStore();
  const unsubscribe = store.sub(playgroundOverrideCountAtom, () => undefined);
  expect(store.get(lampConfigAtom)).toEqual({
    ...DEFAULT_LAMP_CONFIG,
    kelvin: 5100,
  });
  expect(store.get(playgroundOverrideCountAtom)).toBe(2);
  expect(warn).toHaveBeenCalledWith(
    "Ignoring invalid Playground setting: poolRadiusPx"
  );
  unsubscribe();
});
