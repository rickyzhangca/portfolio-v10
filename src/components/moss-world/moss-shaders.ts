/**
 * WGSL shaders for Moss World's Real-Time WebGPU 3D Volumetric Rolling Cloud Sea
 * (Nubis 3D Perlin-Worley raymarching in 90-deg straight-down close-up view) +
 * Crisp 5x7 ASCII Clouds (default) / Pure Volumetric Clouds (`M` toggle) +
 * Cycles-baked Space Black Apple iPad Pro + Native GPU Liquid Glass HUD:
 *
 * Startup Compute Bake (`CLOUD_NOISE_3D_WGSL`): One-time tileable 128x128x128
 *   3D Perlin-Worley cumulus shape & detail volume texture (`cloudVolTex`).
 * Compute Pass (`WAKE_COMPUTE_WGSL`): 192x128 spring-damper air-wake grid for
 *   swirling/parting upper cloud vapor on pointer glide & tap ripples.
 * Pass 1 (`CLOUD_RAYMARCH_WGSL` -> MRT `cloudColTex` + `cloudFlowTex`):
 *   True 90-deg top-down close-up volumetric raymarching with vertical wind
 *   shear, 3D internal cumulus boiling, 6-step sun self-shadowing, Beer-Lambert
 *   + Nubis powder multi-scattering, Henyey-Greenstein silver lining, and real
 *   3D height-aware iPad Pro shadow cast across rolling cloud billows.
 * Pass 2A (Default — `ASCII_REDUCE_WGSL` + `ASCII_DRAW_WGSL` -> `sceneTex`):
 *   Nearest-neighbor 5x7 crisp pixel ASCII clouds (calm azure sky stipples,
 *   turned directional vapor strokes along rolling cloud edges, and sculpted
 *   typographic cumulus peaks with energy-conserving per-cell color solve).
 * Pass 2B (Toggle via `M` — `CLOUD_PRESENT_WGSL` -> `sceneTex`):
 *   Pure luminous 3D volumetric rolling cumulus cloud sea.
 * Pass 2C (`IPAD_PRO_WGSL` -> `sceneTex`):
 *   Tack-sharp Cycles-baked Space Black Apple iPad Pro with 3D elevation
 *   parallax and 100% color-accurate sRGB Retina XDR screen.
 * Pass 3 (`DOWNSAMPLE_WGSL`, `BLUR_WGSL`): Quarter-res frosted
 *   backdrop (`frostedTex`).
 * Pass 4 (`COMPOSITE_WGSL`): Swapchain composite + Native GPU Liquid Glass HUD.
 */

export const WAKE_GRID_W = 192;
export const WAKE_GRID_H = 128;
export const CLOUD_VOL_SIZE = 128;
export const CLOUD_DETAIL_SIZE = 32;

/** Float offsets into the 16-byte-aligned `Frame` uniform buffer. */
export const FRAME = {
  asciiGrid: 68,
  cloudFlags: 16,
  glow: 52,
  ipadBody: 36,
  ipadHalf: 32,
  ipadSprite: 40,
  ipadTilt: 44,
  ipadTransform: 28,
  lens0Rect: 72,
  lens0Style: 76,
  lens1Rect: 80,
  lens1Style: 84,
  pointerWorld: 20,
  ripple: 24,
  scaleTime: 4,
  screenFlags: 60,
  screenStyle: 64,
  slide: 56,
  transition: 48,
  theme: 88,
  viewportCam: 0,
  windDt: 12,
  worldSun: 8,
} as const;

export const FRAME_FLOATS = 92;
