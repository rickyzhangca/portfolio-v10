import { subscribeLamp } from "@/components/lighting/desk-lamp";
import { getVisibleBagStickers } from "@/lib/swag-bag";
import {
  isOnScreen,
  prefersReducedMotion,
  type SwagBagController,
  type SwagBagOptions,
} from "./swag-bag-controller-config";
import { computeLight } from "./swag-bag-controller-light";
import { createBagPointer } from "./swag-bag-controller-pointer";
import { prepareBag } from "./swag-bag-controller-prepare";
import { createBagViewport } from "./swag-bag-viewport";

export type {
  SwagBagController,
  SwagBagOptions,
} from "./swag-bag-controller-config";

/**
 * Runs the swag bag: loads its stickers, simulates the film and the pile,
 * and draws it with WebGL2 whenever something moved or the light changed.
 * It sleeps once everything settles. Rejects where WebGL2 is unavailable.
 */
export const startSwagBag = async ({
  canvas,
  isOpen,
  isPaused,
  onLost,
  onReady,
  print,
  root,
  tiles,
}: SwagBagOptions): Promise<SwagBagController> => {
  const { renderer, sharpen, simulation } = await prepareBag(
    canvas,
    tiles,
    print,
    isOpen
  );
  const reducedMotion = prefersReducedMotion();

  let destroyed = false;
  let paused = isPaused();
  let frame = 0;
  let lastTime = 0;
  let isStale = true;
  let isReady = false;
  let isLampOn = false;
  let unsubscribeLamp: (() => void) | null = null;

  let back: HTMLCanvasElement | null = null;
  const { measure, pickPixelScale, watch } = createBagViewport(
    root,
    sharpen,
    wake
  );

  let hasReportedLoss = false;
  const draw = () => {
    if (destroyed || paused) {
      return;
    }
    if (renderer.isLost()) {
      if (!hasReportedLoss) {
        hasReportedLoss = true;
        onLost();
      }
      return;
    }
    const { rect, scale } = measure();
    if (!isOnScreen(rect) && isReady) {
      isStale = true;
      return;
    }
    isStale = false;
    renderer.render({
      back,
      film: simulation.film,
      fill: simulation.fill,
      finger: simulation.finger,
      light: computeLight(isLampOn, rect, scale),
      pixelScale: pickPixelScale(scale),
      stickers: getVisibleBagStickers(simulation.stickers),
      stickersVersion: simulation.stickersVersion,
      zipProfile: simulation.zipProfile,
    });
    if (!isReady) {
      isReady = true;
      onReady();
    }
  };

  const tick = (time: number) => {
    frame = 0;
    if (destroyed || paused) {
      return;
    }
    const dt = lastTime ? (time - lastTime) / 1000 : 1 / 60;
    lastTime = time;
    pointer.sampleDrag(time, dt);
    simulation.step(dt);
    draw();
    if (simulation.isActive() || pointer.isDragging(time)) {
      wake();
    } else {
      lastTime = 0;
    }
  };

  function wake() {
    if (!(frame || destroyed || paused)) {
      frame = requestAnimationFrame(tick);
    }
  }

  const pointer = createBagPointer({
    measure,
    reducedMotion,
    root,
    simulation,
    wake,
  });

  const onVisible = () => {
    if (isStale) {
      wake();
    }
  };
  let unwatch = paused ? null : watch(onVisible);

  draw();

  return {
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(frame);
      unsubscribeLamp?.();
      unwatch?.();
      pointer.destroy();
      renderer.destroy();
    },
    setBackCanvas: (next) => {
      if (next === back) {
        return;
      }
      back?.getContext("2d")?.clearRect(0, 0, back.width, back.height);
      back = next;
      isStale = true;
      draw();
    },
    setLamp: (isOn) => {
      if (isOn === isLampOn) {
        return;
      }
      isLampOn = isOn;
      unsubscribeLamp?.();
      unsubscribeLamp = null;
      if (isOn) {
        // The lamp's own frame: redraw with it unless our loop is about to.
        unsubscribeLamp = subscribeLamp(() => {
          if (!frame) {
            draw();
          }
        });
      }
      wake();
    },
    setOpen: (next) => {
      simulation.setOpen(next, { immediate: reducedMotion });
      wake();
    },
    setPaused: (next) => {
      if (paused === next || destroyed) {
        return;
      }
      // The flight scales the last image, not the desk camera. Never resize
      // or re-light the canvas against those temporary screen coordinates.
      paused = next;
      if (paused) {
        cancelAnimationFrame(frame);
        frame = 0;
        lastTime = 0;
        unwatch?.();
        unwatch = null;
      } else {
        unwatch = watch(onVisible);
        wake();
      }
    },
    setPeek: (next) => {
      simulation.setPeek(next);
      wake();
    },
  };
};
