import ipadAlbedoUrl from "@/assets/moss-world/ipad-pro-albedo.webp?url";
import ipadSurfaceUrl from "@/assets/moss-world/ipad-pro-surface.webp?url";
import ipadProUrl from "@/assets/moss-world/ipad-pro.webp?url";
import { getMipCount } from "./moss-renderer-media";

const TEX_MIP_RENDER = 0x16;

/** The baked iPad: studio beauty, albedo with AO in alpha, and the surface
 * (normal xy, roughness, metallic), all in one framing (`ipad-pro.json`). */
const IPAD_MAP_URLS = [ipadProUrl, ipadAlbedoUrl, ipadSurfaceUrl] as const;

export interface IpadMaps {
  ipadAlbedoTex: GPUTexture;
  ipadChassisTex: GPUTexture;
  ipadSurfaceTex: GPUTexture;
  ipadTexReady: number;
}

const decodeMap = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`iPad map request failed (${response.status})`);
  }
  // Data maps: keep every channel exactly as baked.
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
};

export const decodeIpadMaps = () =>
  Promise.allSettled(IPAD_MAP_URLS.map(decodeMap));

const upload = (
  device: GPUDevice,
  bitmap: ImageBitmap,
  generateMips: (texture: GPUTexture, levels: number) => void
) => {
  const levels = getMipCount(bitmap.width, bitmap.height);
  const texture = device.createTexture({
    format: "rgba8unorm",
    mipLevelCount: levels,
    size: [bitmap.width, bitmap.height],
    usage: TEX_MIP_RENDER,
  });
  device.queue.copyExternalImageToTexture(
    { source: bitmap },
    { premultipliedAlpha: false, texture },
    [bitmap.width, bitmap.height]
  );
  generateMips(texture, levels);
  return texture;
};

export const loadIpadMaps = async (
  device: GPUDevice,
  blankDark: GPUTexture,
  images: ReturnType<typeof decodeIpadMaps>,
  mips: Promise<(texture: GPUTexture, levels: number) => void>
): Promise<IpadMaps> => {
  const settled = await images;
  const bitmaps = settled.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : []
  );
  try {
    const failed = settled.find((result) => result.status === "rejected");
    if (failed) {
      throw failed.reason;
    }
    const generateMips = await mips;
    const [chassis, albedo, surface] = bitmaps.map((bitmap) =>
      upload(device, bitmap, generateMips)
    );
    if (!(chassis && albedo && surface)) {
      throw new Error("iPad maps missing");
    }
    return {
      ipadAlbedoTex: albedo,
      ipadChassisTex: chassis,
      ipadSurfaceTex: surface,
      ipadTexReady: 1,
    };
  } catch (error) {
    console.warn("Moss World is using the procedural iPad chassis.", error);
    return {
      ipadAlbedoTex: blankDark,
      ipadChassisTex: blankDark,
      ipadSurfaceTex: blankDark,
      ipadTexReady: 0,
    };
  } finally {
    for (const bitmap of bitmaps) {
      bitmap.close();
    }
  }
};
