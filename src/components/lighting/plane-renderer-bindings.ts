import {
  SHADOW_ATLAS_H,
  SHADOW_ATLAS_W,
  SHADOW_TILE_H,
  SHADOW_TILE_W,
} from "./plane-renderer-passes";
import type { VariantBakeTextures } from "./plane-renderer-resources";

/** GPUTextureUsage.RENDER_ATTACHMENT (0x10). */
export const RENDER_ATTACHMENT_USAGE = 0x10;
/** GPUTextureUsage.RENDER_ATTACHMENT (0x10) + TEXTURE_BINDING (0x04). */
const SHADOW_ATLAS_USAGE = 0x14;

export const createShadowAtlas = (
  device: GPUDevice,
  group1Layout: GPUBindGroupLayout
) => {
  // Dedicated per-surface shadow atlas so two active canvases in one batched
  // frame encoder never overwrite each other's shadow map.
  const shadowAtlasTexture = device.createTexture({
    format: "r8unorm",
    size: [SHADOW_ATLAS_W, SHADOW_ATLAS_H],
    usage: SHADOW_ATLAS_USAGE,
  });
  const shadowDepthTexture = device.createTexture({
    format: "depth24plus",
    size: [SHADOW_ATLAS_W, SHADOW_ATLAS_H],
    usage: RENDER_ATTACHMENT_USAGE,
  });
  const shadowAtlasView = shadowAtlasTexture.createView();
  const shadowDepthView = shadowDepthTexture.createView();

  const filteredShadowTextures = Array.from({ length: 2 }, () =>
    device.createTexture({
      format: "r16float",
      label: "Plane shadow coverage",
      size: [SHADOW_TILE_W, SHADOW_TILE_H],
      usage: SHADOW_ATLAS_USAGE,
    })
  );
  const [resolved, horizontal] = filteredShadowTextures.map((texture) =>
    texture.createView()
  );
  // Resolve into A, blur A -> B -> A, then sample A in the main pass.
  const shadowReadBindGroups = [shadowAtlasView, resolved, horizontal].map(
    (view) =>
      device.createBindGroup({
        entries: [{ binding: 0, resource: view }],
        layout: group1Layout,
      })
  );
  return {
    filteredShadowTextures,
    filteredShadowViews: [resolved, horizontal, resolved],
    shadowReadBindGroup: shadowReadBindGroups[1],
    shadowAtlasTexture,
    shadowAtlasView,
    shadowDepthTexture,
    shadowDepthView,
    shadowReadBindGroups,
  };
};

export const createPlaneBindGroupFactory = (
  device: GPUDevice,
  group0Layout: GPUBindGroupLayout,
  uniformBuffer: GPUBuffer,
  sheetTexture: GPUTexture,
  sampler: GPUSampler
) => {
  const sheetArrayView = sheetTexture.createView({ dimension: "2d-array" });
  return (bake: VariantBakeTextures) =>
    device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: sheetArrayView },
        { binding: 2, resource: sampler },
        {
          binding: 3,
          resource: bake.mapsTexture.createView({ dimension: "2d-array" }),
        },
        {
          binding: 4,
          resource: bake.prtTexture.createView({ dimension: "2d-array" }),
        },
      ],
      layout: group0Layout,
    });
};
