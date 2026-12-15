import { isLampPaused, wakeLamp } from "./desk-lamp";
import { POUR_MS, pourProgress, WAVE } from "./desk-liquid";

const HANDOFF_MS = 220;

export const createMaterialWave = (
  canvas: HTMLCanvasElement,
  data: Float32Array
) => {
  let start = 0;
  let rate = 1;
  let flowing: boolean | undefined;
  let target = false;
  let pending = false;
  const settle = () => {
    flowing = undefined;
    pending = false;
    data[WAVE.direction] = 0;
    delete canvas.dataset.materialWave;
    canvas.dataset.deskBackground = target ? "white-oak" : "laminate";
  };
  return {
    select(oak: boolean) {
      if (canvas.dataset.deskBackground === undefined) {
        target = oak;
        settle();
        return;
      }
      if (target === oak) {
        return;
      }
      target = oak;
      pending =
        flowing !== undefined ||
        canvas.dataset.deskBackground !== (oak ? "white-oak" : "laminate");
      if (flowing !== undefined && rate === 1) {
        // Finish outward before releasing the latest selection from centre.
        const now = performance.now();
        const elapsed = now - start;
        rate = Math.max(1, (POUR_MS - elapsed) / HANDOFF_MS);
        start = now - elapsed / rate;
      }
    },
    active(pass: number, pour: () => { width: number; height: number }) {
      if (!pending) {
        return false;
      }
      let t = ((performance.now() - start) * rate) / POUR_MS;
      if (
        (t >= 1 && flowing === target) ||
        pass ||
        isLampPaused() ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        settle();
        return false;
      }
      if (flowing === undefined || t >= 1) {
        const grid = pour();
        start = performance.now();
        rate = 1;
        t = 0;
        flowing = target;
        data[WAVE.width] = grid.width;
        data[WAVE.height] = grid.height;
        canvas.dataset.materialWave = flowing ? "white-oak" : "laminate";
      }
      data[WAVE.progress] = pourProgress(t);
      data[WAVE.direction] = flowing ? 1 : -1;
      wakeLamp();
      return true;
    },
  };
};
