const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

// ---------------------------------------------------------------------------
// Reference Linear-HDR / sRGB / Analytic AgX Punchy helpers (exact JS mirror
// of `STUDIO_RIG_WGSL` so CPU tests and calibration share one ground truth).
// ---------------------------------------------------------------------------

/** AgX inset matrix (row-major) compressing primaries for smooth highlight desaturation. */
const AGX_INSET_ROWS = [
  [0.842_479_06, 0.078_433_6, 0.079_223_75],
  [0.042_328_24, 0.878_468_64, 0.079_166_13],
  [0.042_375_65, 0.078_433_6, 0.879_142_97],
] as const;

/** Exact inverse AgX outset matrix (row-major) restoring vivid midtone chroma. */
const AGX_OUTSET_ROWS = [
  [1.196_879_01, -0.098_020_88, -0.099_029_74],
  [-0.052_896_85, 1.151_903_13, -0.098_961_18],
  [-0.052_971_64, -0.098_043_45, 1.151_073_67],
] as const;

const AGX_EXPOSURE = 1.35;
const AGX_MIN_EV = -12.473_93;
const AGX_MAX_EV = 4.026_069;
const AGX_EV_SPAN = AGX_MAX_EV - AGX_MIN_EV;
const AGX_PUNCHY_SATURATION = 1.14;
const AGX_PUNCHY_POWER = 1.08;

/** Exact piecewise IEC 61966-2-1 sRGB-to-linear transfer for one channel. */
export const srgbToLinearChannel = (c: number): number => {
  const x = Math.max(c, 0);
  return x <= 0.040_45 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};

/** Exact piecewise IEC 61966-2-1 linear-to-sRGB transfer for one channel. */
export const linearToSrgbChannel = (c: number): number => {
  const x = clamp(c, 0, 1);
  return x <= 0.003_130_8 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
};

export const srgbToLinear = (
  rgb: readonly [number, number, number]
): [number, number, number] => [
  srgbToLinearChannel(rgb[0]),
  srgbToLinearChannel(rgb[1]),
  srgbToLinearChannel(rgb[2]),
];

export const linearToSrgb = (
  rgb: readonly [number, number, number]
): [number, number, number] => [
  linearToSrgbChannel(rgb[0]),
  linearToSrgbChannel(rgb[1]),
  linearToSrgbChannel(rgb[2]),
];

const agxContrastChannel = (x: number): number => {
  const x2 = x * x;
  const x4 = x2 * x2;
  return (
    15.5 * x4 * x2 -
    40.14 * x4 * x +
    31.96 * x4 -
    6.868 * x2 * x +
    0.4298 * x2 +
    0.1191 * x -
    0.002_32
  );
};

/**
 * Analytic AgX Punchy filmic tone-mapper: linear HDR `[0, +Inf)` -> tone-mapped
 * linear display RGB `[0, 1]`. Matches `rigAgxTonemap` in `STUDIO_RIG_WGSL`.
 */
export const agxTonemapLinear = (
  hdr: readonly [number, number, number]
): [number, number, number] => {
  const r0 = Math.max(hdr[0], 0);
  const g0 = Math.max(hdr[1], 0);
  const b0 = Math.max(hdr[2], 0);
  if (Math.max(r0, g0, b0) <= 1e-8) {
    return [0, 0, 0];
  }
  const er = r0 * AGX_EXPOSURE;
  const eg = g0 * AGX_EXPOSURE;
  const eb = b0 * AGX_EXPOSURE;

  const mapChannel = (row: readonly [number, number, number]) => {
    const inset = Math.max(row[0] * er + row[1] * eg + row[2] * eb, 1e-10);
    const logVal = clamp(Math.log2(inset), AGX_MIN_EV, AGX_MAX_EV);
    const norm = (logVal - AGX_MIN_EV) / AGX_EV_SPAN;
    return srgbToLinearChannel(clamp(agxContrastChannel(norm), 0, 1));
  };

  const c0 = mapChannel(AGX_INSET_ROWS[0]);
  const c1 = mapChannel(AGX_INSET_ROWS[1]);
  const c2 = mapChannel(AGX_INSET_ROWS[2]);

  const outR = Math.max(
    AGX_OUTSET_ROWS[0][0] * c0 +
      AGX_OUTSET_ROWS[0][1] * c1 +
      AGX_OUTSET_ROWS[0][2] * c2,
    0
  );
  const outG = Math.max(
    AGX_OUTSET_ROWS[1][0] * c0 +
      AGX_OUTSET_ROWS[1][1] * c1 +
      AGX_OUTSET_ROWS[1][2] * c2,
    0
  );
  const outB = Math.max(
    AGX_OUTSET_ROWS[2][0] * c0 +
      AGX_OUTSET_ROWS[2][1] * c1 +
      AGX_OUTSET_ROWS[2][2] * c2,
    0
  );

  const luma = 0.2126 * outR + 0.7152 * outG + 0.0722 * outB;
  const satR = Math.max(luma + (outR - luma) * AGX_PUNCHY_SATURATION, 0);
  const satG = Math.max(luma + (outG - luma) * AGX_PUNCHY_SATURATION, 0);
  const satB = Math.max(luma + (outB - luma) * AGX_PUNCHY_SATURATION, 0);

  return [
    clamp(satR > 0 ? satR ** AGX_PUNCHY_POWER : 0, 0, 1),
    clamp(satG > 0 ? satG ** AGX_PUNCHY_POWER : 0, 0, 1),
    clamp(satB > 0 ? satB ** AGX_PUNCHY_POWER : 0, 0, 1),
  ];
};

/**
 * Analytic AgX Punchy filmic tone-mapper outputting display-referred sRGB `[0, 1]`
 * ready for non-sRGB `bgra8unorm` / `rgba8unorm` WebGPU canvases.
 * Matches `rigToneMapLinearToSrgb` in `STUDIO_RIG_WGSL`.
 */
export const toneMapLinearToSrgb = (
  hdr: readonly [number, number, number]
): [number, number, number] => linearToSrgb(agxTonemapLinear(hdr));
