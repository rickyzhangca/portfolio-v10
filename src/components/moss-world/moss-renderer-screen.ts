import type { SharedMossGpu } from "./moss-renderer-gpu-types";
import {
  emptySlot,
  getMossMediaElement,
  syncSlot,
} from "./moss-renderer-media";
import type { MossSlideSource } from "./moss-renderer-types";

export const createMossScreen = (
  shared: SharedMossGpu,
  frameBuffer: GPUBuffer
) => {
  const { device } = shared;
  let curSlot = emptySlot();
  let prevSlot = emptySlot();
  let curSource: MossSlideSource | null = null;
  let prevSource: MossSlideSource | null = null;
  let dirty = true;
  let ipadBindGroup: GPUBindGroup;
  const rebuild = (cloudView?: GPUTextureView) => {
    ipadBindGroup = device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: shared.ipadChassisTex.createView() },
        {
          binding: 2,
          resource: (curSlot.texture ?? shared.blankDark).createView(),
        },
        {
          binding: 3,
          resource: (
            prevSlot.texture ??
            curSlot.texture ??
            shared.blankDark
          ).createView(),
        },
        { binding: 4, resource: shared.anisoSampler },
        { binding: 5, resource: shared.linSampler },
        { binding: 6, resource: cloudView ?? shared.blankDark.createView() },
        { binding: 7, resource: shared.ipadAlbedoTex.createView() },
        { binding: 8, resource: shared.ipadSurfaceTex.createView() },
      ],
      layout: shared.ipadProLayout,
    });
    dirty = false;
  };
  rebuild();
  return {
    get curSlot() {
      return curSlot;
    },
    get prevSlot() {
      return prevSlot;
    },
    get curSource() {
      return curSource;
    },
    destroy: () => {
      curSlot.texture?.destroy();
      prevSlot.texture?.destroy();
    },
    markDirty: () => {
      dirty = true;
    },
    setActiveMedia: (
      current: MossSlideSource,
      previous?: MossSlideSource | null
    ) => {
      curSource = current;
      prevSource = previous ?? null;
      dirty = true;
    },
    sync: (cloudView: GPUTextureView) => {
      const current = getMossMediaElement(curSource);
      const previous = getMossMediaElement(prevSource);
      if (
        (previous && previous === curSlot.key && current !== curSlot.key) ||
        (current && current === prevSlot.key && previous !== prevSlot.key)
      ) {
        [curSlot, prevSlot] = [prevSlot, curSlot];
        dirty = true;
      }
      if (syncSlot(device, shared.generateMips, curSlot, curSource)) {
        dirty = true;
      }
      if (syncSlot(device, shared.generateMips, prevSlot, prevSource)) {
        dirty = true;
      }
      if (dirty) {
        rebuild(cloudView);
      }
      return ipadBindGroup;
    },
  };
};
