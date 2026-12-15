import { Frame } from "./frame-struct.wgsl";
// @common-math

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var cellTex: texture_2d<f32>;
@group(0) @binding(2) var atlasTex: texture_2d<f32>;
@group(0) @binding(3) var<storage, read> covers: array<f32>;
@group(0) @binding(4) var nearSamp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: VOut;
  o.pos = vec4f(xy, 0.0, 1.0);
  return o;
}

// 4x4 Bayer ordered dither in [-0.5, 0.5] to eliminate harsh ASCII staircase contour bands!
fn bayer4x4(cell: vec2f) -> f32 {
  let m = array<f32, 16>(
    0.0, 8.0, 2.0, 10.0,
    12.0, 4.0, 14.0, 6.0,
    3.0, 11.0, 1.0, 9.0,
    15.0, 7.0, 13.0, 5.0
  );
  let ix = u32(cell.x) & 3u;
  let iy = u32(cell.y) & 3u;
  return (m[iy * 4u + ix] + 0.5) / 16.0 - 0.5;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let dpr = max(frame.scaleTime.z, 1.0);
  let fcCss = in.pos.xy / dpr;
  let viewportCss = max(frame.viewportCam.xy / dpr, vec2f(1.0));
  let cellSize = vec2f(5.0, 7.0);
  let cell = floor(fcCss / cellSize);
  let local = fract(fcCss / cellSize);
  let grid = max(frame.asciiGrid.xy, vec2f(1.0));

  let cellUv = (cell + vec2f(0.5)) / grid;
  let invGrid = 1.0 / grid;
  let texel = textureSampleLevel(cellTex, nearSamp, cellUv, 0.0);
  let c = clamp(texel.rgb, vec3f(0.0), vec3f(1.0));
  let l = luminance(c);
  // 4-neighbor unsharp local contrast reveals internal cumulus ridges, puffs, and crevices as varied ASCII glyphs!
  let lN = luminance(clamp(textureSampleLevel(cellTex, nearSamp, clamp(cellUv + vec2f(0.0, -invGrid.y), vec2f(0.0), vec2f(1.0)), 0.0).rgb, vec3f(0.0), vec3f(1.0)));
  let lS = luminance(clamp(textureSampleLevel(cellTex, nearSamp, clamp(cellUv + vec2f(0.0, invGrid.y), vec2f(0.0), vec2f(1.0)), 0.0).rgb, vec3f(0.0), vec3f(1.0)));
  let lW = luminance(clamp(textureSampleLevel(cellTex, nearSamp, clamp(cellUv + vec2f(-invGrid.x, 0.0), vec2f(0.0), vec2f(1.0)), 0.0).rgb, vec3f(0.0), vec3f(1.0)));
  let lE = luminance(clamp(textureSampleLevel(cellTex, nearSamp, clamp(cellUv + vec2f(invGrid.x, 0.0), vec2f(0.0), vec2f(1.0)), 0.0).rgb, vec3f(0.0), vec3f(1.0)));
  let localContrast = l - 0.25 * (lN + lS + lW + lE);
  let dither = bayer4x4(cell);

  let glyphCount = frame.asciiGrid.z;
  let rampCount = frame.asciiGrid.w;
  // Wide 3D tonal distribution + unsharp local relief: only highest sunlit cauliflower crowns hit @,
  // sunlit slopes flow through # * o =, and shaded cerulean cloud pockets read vividly as + - :!
  let night = frame.theme.x;
  let vBase = smoothstep(mix(0.14, 0.055, night), mix(0.96, 0.44, night), l);
  let v = clamp(vBase + localContrast * mix(2.1, 4.0, night), 0.0, 1.0);

  var idx = 1.0;
  if (texel.a >= 0.0 && v > 0.12 && v < 0.86) {
    // Rolling billow edge: curling directional stroke turned smoothly with cloud contour!
    let bin = floor(texel.a);
    let wCont = clamp(v * 3.6 + dither * 0.85, 0.0, 3.0);
    let weight = floor(wCont + 0.5);
    idx = rampCount + weight * 8.0 + bin;
  } else {
    let cloudAlpha = clamp(-texel.a - 0.01, 0.0, 1.0);
    // Open sky stays calm cobalt (. :), while 3D cumulus billows span the full typographic depth ramp!
    let skyLevel = 0.08 + 0.18 * smoothstep(0.14, 0.65, l) + localContrast * 0.8;
    let cloudLevel = 0.16 + 0.84 * pow(v, 1.28);
    let skyToCloud = mix(skyLevel, cloudLevel, smoothstep(0.05, 0.36, cloudAlpha));
    let rawIdx = skyToCloud * (rampCount - 1.0) + dither * 0.95;
    idx = clamp(floor(rawIdx + 0.5), 1.0, rampCount - 1.0);
  }

  let atlasUv = vec2f((idx + local.x) / max(glyphCount, 1.0), local.y);
  let m = textureSampleLevel(atlasTex, nearSamp, atlasUv, 0.0).r;
  let f = max(covers[u32(idx + 0.5)], 0.02);

  // Sculpted daylight ASCII color solve: snow-white sunlit crowns + crisp saturated cerulean-blue 3D shadows (zero grey!).
  let cloudPresence = select(clamp(-texel.a - 0.01, 0.0, 1.0), 0.78, texel.a >= 0.0);
  let isCloud = smoothstep(0.08, 0.45, cloudPresence);
  let sunLit = smoothstep(0.56, 0.94, l);

  let skyInk = mix(c * vec3f(1.24, 1.30, 1.38), vec3f(0.76, 0.90, 1.0), 0.34);
  let cloudInk = mix(
    mix(c * vec3f(1.06, 1.14, 1.24), vec3f(0.84, 0.92, 1.0), 0.38),
    vec3f(1.0, 1.0, 1.0),
    sunLit
  );
  let moonInk = mix(c * vec3f(1.18, 1.22, 1.30), vec3f(0.48, 0.58, 0.75), v * 0.26);
  let ink = clamp(mix(mix(skyInk, cloudInk, isCloud), moonInk, night), vec3f(0.0), vec3f(1.0));

  let skyBg = c * vec3f(0.88, 0.94, 1.02);
  let cloudBg = mix(
    c * vec3f(0.78, 0.86, 0.98),
    mix(c * vec3f(0.84, 0.91, 1.0), vec3f(0.84, 0.91, 0.99), 0.28),
    sunLit
  );
  let bg = clamp(mix(mix(skyBg, cloudBg, isCloud), c * vec3f(0.72, 0.78, 0.90), night), vec3f(0.0), vec3f(1.0));
  var col = select(bg, ink, m > 0.5);
  col = mix(col, ink, m * (1.0 - f) * 0.06);

  let vg = (fcCss / viewportCss - vec2f(0.5)) * vec2f(1.12, 0.88);
  col *= 1.0 - 0.04 * pow(clamp(dot(vg, vg) * 2.2, 0.0, 1.0), 1.6);

  // Premultiplied spatial cloud-deck aperture matching the volumetric pass.
  let alt = clamp(frame.transition.x, 0.0, 1.0);
  var outAlpha = 1.0;
  if (alt < 0.999) {
    let cloudMask = select(-texel.a - 0.01, 2.0 * fract(texel.a), texel.a >= 0.0);
    outAlpha = mix(clamp(cloudMask, 0.0, 1.0), 1.0, skyBehindCloud(alt));
  }
  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)) * outAlpha, outAlpha);
}
