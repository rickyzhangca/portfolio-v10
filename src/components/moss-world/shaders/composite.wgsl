import { Frame } from "./frame-struct.wgsl";
// @common-math

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var sceneTex: texture_2d<f32>;
@group(0) @binding(2) var frostedTex: texture_2d<f32>;
@group(0) @binding(3) var linSamp: sampler;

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

fn sampleChromatic(tex: texture_2d<f32>, uv: vec2f, disp: vec2f) -> vec3f {
  let uvR = clamp(uv + disp, vec2f(0.001), vec2f(0.999));
  let uvG = clamp(uv, vec2f(0.001), vec2f(0.999));
  let uvB = clamp(uv - disp, vec2f(0.001), vec2f(0.999));
  let r = textureSampleLevel(tex, linSamp, uvR, 0.0).r;
  let g = textureSampleLevel(tex, linSamp, uvG, 0.0).g;
  let b = textureSampleLevel(tex, linSamp, uvB, 0.0).b;
  return vec3f(r, g, b);
}

// How much of the frost blur the glass lenses mix in at their middle.
const LENS_BLUR: f32 = 0.75;

fn applyGlassLens(
  baseColor: vec3f,
  fragCss: vec2f,
  uv: vec2f,
  viewportCss: vec2f,
  rect: vec4f,
  style: vec4f,
  isClearButton: bool
) -> vec3f {
  if (style.w < 0.5 || rect.z <= 1.0 || rect.w <= 1.0) {
    return baseColor;
  }

  let halfSize = rect.zw * 0.5;
  let center = rect.xy + halfSize;
  let p = fragCss - center;
  let radius = min(style.x, min(halfSize.x, halfSize.y));
  let d = sdRoundBox(p, halfSize, radius);

  if (d > 64.0) {
    return baseColor;
  }

  var color = baseColor;

  // Airy, clean daylight drop shadow (no muddy black halo around the glass!).
  let dShadow = sdRoundBox(p - vec2f(0.0, 10.0), max(halfSize - vec2f(2.0), vec2f(1.0)), max(radius - 2.0, 1.0));
  let outerMask = smoothstep(-1.0, 1.5, d);
  let softShadow = 0.13 * exp(-max(dShadow, 0.0) / 22.0) * outerMask;
  let contactShadow = 0.07 * exp(-max(d, 0.0) / 4.0) * smoothstep(-0.5, 1.0, d);
  color *= 1.0 - clamp(softShadow + contactShadow, 0.0, 0.20);

  if (d > 1.2) {
    return color;
  }

  let inset = max(0.0, -d);
  let bevelWidth = max(style.y, 2.0);
  let refractStrength = style.z;
  let grad = sdRoundBoxNormal(p, halfSize, radius, 0.75);

  // True Glisse / Liquid Glass quarter-circle meniscus optics (matching liquid-glass/engine.ts):
  // flat distortion-free interior (x = 1 -> pull = 0), smooth convex refraction right at the bezel!
  let x = clamp(inset / bevelWidth, 0.0, 1.0);
  let meniscus = 1.0 - sqrt(max((2.0 - x) * x, 0.0));
  let bevelPull = -grad * (meniscus * refractStrength);
  let refractedUv = clamp(uv + bevelPull / viewportCss, vec2f(0.001), vec2f(0.999));

  // Crisp optical RGB chromatic dispersion strictly along the curved bezel meniscus.
  let disp = -grad * (meniscus * refractStrength * 0.14) / viewportCss;
  let sharpRgb = sampleChromatic(sceneTex, refractedUv, disp);

  // Both lenses (the dock and Close) soften what they bend: most of the
  // frost blur in the middle, less toward the refracting rim (small Close is
  // nearly all rim, so the rim keeps some too). Until the frost targets
  // exist, frostedTex is the sharp scene.
  let clearEdge = clamp(pow(meniscus, 0.85), 0.0, 1.0);
  let frostedRgb = sampleChromatic(frostedTex, refractedUv, disp * 0.35);
  var glassCol = mix(sharpRgb, frostedRgb, LENS_BLUR * (1.0 - 0.3 * clearEdge));

  // Subtle daylight vibrancy lift (clean, luminous glass never looks grey or muddy).
  let luma = dot(glassCol, vec3f(0.2126, 0.7152, 0.0722));
  glassCol = clamp(vec3f(luma) + (glassCol - vec3f(luma)) * 1.18, vec3f(0.0), vec3f(1.0));

  // Hover / press luminosity boost encoded cleanly in style.w (> 1.0 = interactive glow, like About GlassButton!).
  let hoverGlow = clamp(style.w - 1.0, 0.0, 1.0);

  // Clean luminous white crystal veil (thins out at the curved meniscus rim so refracted sky shines through).
  let verticalFrac = clamp(p.y / max(halfSize.y, 1.0) * 0.5 + 0.5, 0.0, 1.0);
  let baseVeil = select(mix(0.24, 0.16, verticalFrac), mix(0.30, 0.20, verticalFrac) + hoverGlow * 0.16, isClearButton);
  let veilAlpha = baseVeil * (1.0 - 0.62 * meniscus);
  let whiteCrystal = mix(vec3f(0.985, 0.992, 1.0), vec3f(0.025, 0.04, 0.075), frame.theme.x);
  glassCol = mix(glassCol, whiteCrystal, clamp(veilAlpha, 0.0, 0.78));

  // Crisp directional Fresnel specular rim + upper glass sheen (pure white & cool alpine highlight, ZERO black outline!).
  let lightDir = normalize(vec2f(-0.70, -0.71));
  let ndotl = dot(grad, lightDir);
  let upperSpec = pow(max(0.0, ndotl), 1.6);
  let lowerBounce = pow(max(0.0, -ndotl), 2.0);
  let rimBand = smoothstep(2.0, 0.7, inset) * smoothstep(0.0, 0.45, inset);
  let rimStrength = 0.28 + 0.64 * upperSpec + 0.26 * lowerBounce + hoverGlow * 0.28;
  let innerGlow = exp(-inset / 12.0) * (upperSpec * 0.14 + hoverGlow * 0.16);
  glassCol = mix(glassCol, vec3f(1.0), clamp(rimBand * rimStrength + innerGlow, 0.0, 0.96));

  // Hairline translucent optical definition (barely-there 6% cool edge instead of dirty 22% black).
  let hairline = smoothstep(0.9, 0.0, inset) * 0.06;
  glassCol *= 1.0 - hairline;

  let lensMask = 1.0 - smoothstep(-0.65, 0.65, d);
  return mix(color, clamp(glassCol, vec3f(0.0), vec3f(1.0)), lensMask);
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let viewport = frame.viewportCam.xy;
  let dpr = max(frame.scaleTime.z, 1.0);
  let uv = in.pos.xy / viewport;
  let viewportCss = viewport / dpr;
  let fragCss = in.pos.xy / dpr;

  let sceneSample = textureSampleLevel(sceneTex, linSamp, uv, 0.0);
  let alpha = clamp(sceneSample.a, 0.0, 1.0);
  var color = select(vec3f(0.0), sceneSample.rgb / max(alpha, 1e-4), alpha > 1e-4);
  if (alpha > 0.98) {
    color = applyGlassLens(color, fragCss, uv, viewportCss, frame.lens0Rect, frame.lens0Style, true);
    color = applyGlassLens(color, fragCss, uv, viewportCss, frame.lens1Rect, frame.lens1Style, true);
  }

  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)) * alpha, alpha);
}
