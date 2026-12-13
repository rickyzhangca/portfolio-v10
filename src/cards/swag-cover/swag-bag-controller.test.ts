import { afterEach, describe, expect, it, vi } from "vitest";
import { BAG_WIDTH, createBagSimulation } from "@/lib/swag-bag";
import { startSwagBag } from "./swag-bag-controller";
import { prepareBag } from "./swag-bag-controller-prepare";

vi.mock("./swag-bag-controller-prepare", () => ({ prepareBag: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const setup = async (paused = false) => {
  vi.useFakeTimers();
  vi.stubGlobal("devicePixelRatio", 1);
  let notify: () => void = () => undefined;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        notify = () => callback([{ isIntersecting: true }]);
      }
      observe = vi.fn();
      disconnect = vi.fn();
    }
  );
  const root = document.createElement("div");
  const measure = vi
    .spyOn(root, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(0, 0, BAG_WIDTH, 240));
  const renderer = {
    destroy: vi.fn(),
    isLost: () => false,
    render: vi.fn(),
    setAtlas: vi.fn(),
  };
  const sharpen = vi.fn();
  vi.mocked(prepareBag).mockResolvedValue({
    renderer,
    sharpen,
    simulation: createBagSimulation([]),
  });
  const onReady = vi.fn();
  const controller = await startSwagBag({
    canvas: document.createElement("canvas"),
    isOpen: () => false,
    isPaused: () => paused,
    onLost: vi.fn(),
    onReady,
    print: { title: "Swag" },
    root,
    tiles: [],
  });
  return { controller, measure, notify, onReady, renderer, sharpen };
};

describe("Moss flight over the swag bag", () => {
  it("keeps the last frame through a stale intersection and zoom, then measures the returned desk", async () => {
    const { controller, measure, notify, renderer, sharpen } = await setup();
    try {
      measure.mockReturnValue(new DOMRect(-500, 0, BAG_WIDTH, 240));
      controller.setBackCanvas(document.createElement("canvas"));
      window.dispatchEvent(new WheelEvent("wheel"));
      notify();
      controller.setPaused(true);
      measure
        .mockClear()
        .mockReturnValue(new DOMRect(0, 0, BAG_WIDTH * 3, 240));
      notify();
      controller.setPeek(false);
      window.dispatchEvent(new WheelEvent("wheel"));
      vi.advanceTimersByTime(700);
      expect(measure).not.toHaveBeenCalled();
      expect(renderer.render).toHaveBeenCalledOnce();
      expect(sharpen).toHaveBeenCalledOnce();

      measure.mockReturnValue(new DOMRect(0, 0, BAG_WIDTH * 2, 240));
      controller.setPaused(false);
      vi.advanceTimersToNextFrame();
      expect(renderer.render).toHaveBeenLastCalledWith(
        expect.objectContaining({ pixelScale: 2 })
      );
    } finally {
      controller.destroy();
    }
  });

  it("defers the first draw if the renderer finishes loading in flight", async () => {
    const { controller, onReady, renderer } = await setup(true);
    try {
      controller.setBackCanvas(document.createElement("canvas"));
      controller.setOpen(false);
      vi.advanceTimersByTime(500);
      expect(renderer.render).not.toHaveBeenCalled();
      expect(onReady).not.toHaveBeenCalled();
      controller.setPaused(false);
      vi.advanceTimersToNextFrame();
      expect(renderer.render).toHaveBeenCalledOnce();
      expect(onReady).toHaveBeenCalledOnce();
    } finally {
      controller.destroy();
    }
  });
});
