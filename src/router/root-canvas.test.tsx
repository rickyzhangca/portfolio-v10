import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const loadDesktop = vi.hoisted(() => vi.fn());

vi.mock("@/app-desktop", () => {
  loadDesktop();
  return { DesktopApp: () => <div>Desktop desk</div> };
});

vi.mock("@/app-compact", () => ({
  CompactApp: ({ viewportWidth }: { viewportWidth: number }) => (
    <div>Compact desk at {viewportWidth}px</div>
  ),
}));

const canvasProps = {
  articleOpen: false,
  canvasWindowRef: { current: null },
  mossCoversDesk: false,
  showCanvas: true,
  showMossWorld: false,
  showTimeMachine: false,
};

const resizeTo = async (width: number, settleMs: number) => {
  vi.stubGlobal("innerWidth", width);
  window.dispatchEvent(new Event("resize"));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(settleMs);
    await vi.dynamicImportSettled();
  });
};

afterEach(() => {
  vi.useRealTimers();
  vi.resetModules();
  vi.unstubAllGlobals();
});

describe("canvas startup", () => {
  it("loads only the compact entry below 640px and keeps its first width", async () => {
    vi.stubGlobal("innerWidth", 639);
    const { renderRootCanvas } = await import("./root-canvas");
    const { rerender } = render(renderRootCanvas(canvasProps));
    await screen.findByText("Compact desk at 639px");

    vi.stubGlobal("innerWidth", 640);
    rerender(renderRootCanvas(canvasProps));
    expect(screen.getByText("Compact desk at 639px")).toBeTruthy();
    expect(loadDesktop).not.toHaveBeenCalled();
  });

  it("mounts the desktop at 640px without waiting for a retry timer", async () => {
    vi.stubGlobal("innerWidth", 640);
    const { renderRootCanvas } = await import("./root-canvas");
    vi.useFakeTimers();
    render(renderRootCanvas(canvasProps));
    await act(() => vi.dynamicImportSettled());
    expect(screen.getByText("Desktop desk")).toBeTruthy();
    expect(loadDesktop).toHaveBeenCalledOnce();
  });

  it("swaps layouts once a resize settles across the breakpoint", async () => {
    vi.stubGlobal("innerWidth", 1280);
    const { CANVAS_RESIZE_SETTLE_MS, renderRootCanvas } = await import(
      "./root-canvas"
    );
    // After `resetModules`, the canvas's own atom and store instances.
    const { lightingModeAtom } = await import("@/context/atoms");
    const { getDefaultStore } = await import("jotai");
    vi.useFakeTimers();
    render(renderRootCanvas(canvasProps));
    await act(() => vi.dynamicImportSettled());
    const store = getDefaultStore();
    store.set(lightingModeAtom, "nocturne");

    await resizeTo(400, CANVAS_RESIZE_SETTLE_MS - 1);
    expect(screen.getByText("Desktop desk")).toBeTruthy();
    await resizeTo(390, CANVAS_RESIZE_SETTLE_MS);
    expect(screen.getByText("Compact desk at 390px")).toBeTruthy();
    expect(store.get(lightingModeAtom)).toBe("off");

    // Within the compact range the desk keeps the width it was laid out for.
    await resizeTo(500, CANVAS_RESIZE_SETTLE_MS);
    expect(screen.getByText("Compact desk at 390px")).toBeTruthy();

    await resizeTo(1024, CANVAS_RESIZE_SETTLE_MS);
    expect(screen.getByText("Desktop desk")).toBeTruthy();
    expect(store.get(lightingModeAtom)).toBe("nocturne");
  });
});
