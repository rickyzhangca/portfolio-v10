import type { MossSlideSource } from "./moss-renderer-types";

const TEX_MIP_RENDER = 0x16;

export const getMipCount = (width: number, height: number): number =>
  Math.floor(Math.log2(Math.max(1, width, height))) + 1;

const sourceSize = (
  source: ImageBitmap | HTMLImageElement | HTMLVideoElement
): { height: number; width: number } => {
  if ("videoWidth" in source) {
    return { height: source.videoHeight, width: source.videoWidth };
  }
  if ("naturalWidth" in source) {
    return {
      height: source.naturalHeight || source.height,
      width: source.naturalWidth || source.width,
    };
  }
  return { height: source.height, width: source.width };
};

export interface SlideSlot {
  height: number;
  key: unknown;
  lastVideoTime: number;
  texture: GPUTexture | null;
  width: number;
}

export const emptySlot = (): SlideSlot => ({
  height: 0,
  key: null,
  lastVideoTime: -1,
  texture: null,
  width: 0,
});

export const getMossMediaElement = (source: MossSlideSource | null) => {
  const video = source?.video;
  return video && video.readyState >= 2 && video.videoWidth > 0
    ? video
    : (source?.image ?? null);
};

export const syncSlot = (
  device: GPUDevice,
  generateMips: (texture: GPUTexture, levels: number) => void,
  slot: SlideSlot,
  source: MossSlideSource | null
): boolean => {
  const element = getMossMediaElement(source);
  if (!element) {
    if (slot.texture) {
      slot.texture.destroy();
      slot.texture = null;
      slot.key = null;
      slot.width = 0;
      slot.height = 0;
      return true;
    }
    return false;
  }
  const { height, width } = sourceSize(element);
  if (width === 0 || height === 0) {
    return false;
  }
  const playable = element === source?.video ? source.video : null;
  const isVideo = Boolean(playable);
  const sameElement = slot.key === element;
  if (
    sameElement &&
    (!isVideo || (playable && playable.currentTime === slot.lastVideoTime))
  ) {
    return false;
  }
  let recreated = false;
  if (!(slot.texture && slot.width === width && slot.height === height)) {
    slot.texture?.destroy();
    slot.texture = device.createTexture({
      format: "rgba8unorm",
      label: "Moss project media",
      mipLevelCount: isVideo ? 1 : getMipCount(width, height),
      size: [width, height],
      usage: TEX_MIP_RENDER,
    });
    slot.width = width;
    slot.height = height;
    recreated = true;
  }
  try {
    device.queue.copyExternalImageToTexture(
      { source: element },
      { texture: slot.texture },
      [width, height]
    );
  } catch {
    return recreated;
  }
  if (!isVideo) {
    generateMips(slot.texture, slot.texture.mipLevelCount);
  }
  slot.key = element;
  slot.lastVideoTime = playable ? playable.currentTime : -1;
  return recreated || !sameElement;
};
