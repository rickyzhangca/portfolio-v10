import {
  RIG_PI,
  RIG_STRIP_COOL,
  RIG_STRIP_WARM,
  rigHeightColor,
  rigNormalColor,
  rigSafePow,
  rigToneMapLinearToSrgb
} from "./studio-rig.wgsl";
import { oakAlbedo, oakCoordinates } from "./oak-coordinates.wgsl";

// Unified z = 0 bare-desk shadow plane rendered behind all cards.
// In Desk Lamp mode, draws analytic Gaussian soft shadows + contact shadows
// with multiplicative light transmission. In Nocturne Backlit Mode, renders
// the matte laminate desk (baked relief and roughness, shared with the day), grazing horizon strip sheen falling off
// into #06070a void, crisp dark contact AO, smooth long low-angle shadows
// (zero outer colour smudges on the desk), AgX tonemapping, and IGN dither.
// All coordinates are in viewport CSS px ("screen px").

const MAX_DESK_CASTERS = 64u;

struct DeskCaster {
  // xy: center in screen px, zw: oriented half-size in screen px.
  box: vec4f,
  // xy: orientation (cosA, sinA), z: corner radius in screen px, w: opacity * depth.
  axes: vec4f,
  // x: bottomZ, y: topZ, z: extraLift (above rest), w: flags (1 glass, 2 folder, 4 paper).
  heights: vec4f,
  // xyz: backlit caustic sRGB tint (0..1), w: caustic strength (0 = none, 1 = active).
  caustic: vec4f,
}

struct Globals {
  // xy: viewport size in screen px, z: active caster count, w: intensity (0..1 fade).
  viewport: vec4f,
  // xyz: primary light position in screen px (z = effectiveHeightPx), w: cameraScale.
  light: vec4f,
  // x: nocturneMix (0..1), y: nocturneGlow (0..2), z: horizon azimuth radians,
  // w: render pass (0 = final picture, 1 = shading normals as colour).
  nocturne: vec4f,
  // xy: camera origin in screen px (world-locks the laminate),
  // zw: horizon strip colour-temperature tint (red, green).
  desk: vec4f,
  // xyz: horizon strip endpoint A in screen px (z = nocturneElevationPx),
  // w: horizon strip colour-temperature tint (blue).
  stripA: vec4f,
  // xyz: horizon strip endpoint B in screen px, w: oak scan width in desk px (0 for laminate).
  stripB: vec4f,
  // xy: arrival grid extent, z: pour time, w: oak inside (+1), outside (-1), or idle (0).
  wave: vec4f,
  casters: array<DeskCaster, 64>,
}

@group(0) @binding(0) var<uniform> g: Globals;
// The desk's laminate (tools/blender/desk-laminate-bake.py): rg slopes,
// b roughness, one texel per desk px, tiling; mipped with Toksvig roughness.
@group(0) @binding(1) var laminateTex: texture_2d<f32>;
@group(0) @binding(2) var laminateSampler: sampler;
@group(0) @binding(3) var fibreTex: texture_2d<f32>;
const LAMINATE_TILE = 512.0;
const LAMINATE_MAX_SLOPE = 0.08;
const OAK_SLOPE_SCALE = 1600.0;
override RELIEF_ONLY: bool = false;
// The day desk's white, for the light the relief turns toward the lamp.
const LAMINATE_DAY_ALBEDO = vec3f(0.95, 0.94, 0.92);

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) screen: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.screen = corner * g.viewport.xy;
  return out;
}

// Shadows shift subtly in colour temperature with lamp proximity: warmer
// desk bounce fills shadows directly under the pool, while distant shadows
// settle into deeper cool nocturnal slate matching the outer room ambient.
const SHADOW_TINT_NEAR = vec3f(0.145, 0.142, 0.19);
const SHADOW_TINT_FAR = vec3f(0.085, 0.125, 0.245);
const SHADOW_DEPTH = 1.16;
// Frosted emerald glass transmits a deep forest-green tinted shadow rather
// than pure cool grey (kept dark so it reads as tinted shadow, not a glow).
const GLASS_TRANSMISSION_SCALE = 0.80;
const GLASS_SHADOW_TINT = vec3f(0.04, 0.25, 0.19);
// Deep nocturnal void linear radiance (maps cleanly to #06070a through AgX).
const NOCTURNE_VOID_LINEAR = vec3f(0.0022, 0.0026, 0.0036);
const CONTACT_OPACITY = 0.20;
const CONTACT_BLUR = 3.0;
const CONTACT_FADE = 0.15;
const CONTACT_SPREAD = 0.6;

fn fastErf(x: f32) -> f32 {
  let s = select(-1.0, 1.0, x >= 0.0);
  let x2 = x * x;
  let k = 0.14001229 * x2;
  return s * sqrt(max(1.0 - exp(-x2 * (1.27323954 + k) / (1.0 + k)), 0.0));
}

fn sdRoundBox(p: vec2f, halfSize: vec2f, radius: f32) -> f32 {
  let r = min(radius, min(halfSize.x, halfSize.y));
  let q = abs(p) - (halfSize - vec2f(r));
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

fn casterLocal(point: vec2f, caster: DeskCaster) -> vec2f {
  let d = point - caster.box.xy;
  return vec2f(
    d.x * caster.axes.x + d.y * caster.axes.y,
    -d.x * caster.axes.y + d.y * caster.axes.x,
  );
}

// How much of a soft light a caster hides at `point`, for a Gaussian penumbra
// of `sigma`. A box-like caster uses the exact convolution of its rectangle,
// which is separable: at a corner only a quarter of the light is hidden, so
// corners fade round. erf of the signed distance (kept for round casters,
// where it is close to exact) hides half at a corner as along an edge, and
// boxes got a stamped-out, square-cornered shadow.
fn casterCoverage(point: vec2f, caster: DeskCaster, sigma: f32) -> f32 {
  let local = casterLocal(point, caster);
  let half = caster.box.zw;
  let k = 0.70710678 / max(sigma, 0.5);
  let rect = 0.25
    * (fastErf((half.x - local.x) * k) + fastErf((half.x + local.x) * k))
    * (fastErf((half.y - local.y) * k) + fastErf((half.y + local.y) * k));
  let roundness = clamp(caster.axes.z / max(min(half.x, half.y), 1.0) * 2.0, 0.0, 1.0);
  if (roundness <= 0.001) {
    return clamp(rect, 0.0, 1.0);
  }
  let sd = sdRoundBox(local, half, caster.axes.z);
  let energy = fastErf(half.x * k) * fastErf(half.y * k);
  let rounded = 0.5 * (1.0 - fastErf(sd * k)) * energy;
  return clamp(mix(rect, rounded, roundness), 0.0, 1.0);
}

fn shadowCoverageAt(
  p: vec2f,
  lamp: vec3f,
  caster: DeskCaster,
  h: f32,
  maxReachMult: f32,
  nocturne: f32,
) -> f32 {
  let toLamp = lamp.xy - p;
  let dist = length(toLamp);
  let dir = toLamp / max(dist, 0.0001);
  let rawReach = dist * h / max(lamp.z - h, 1.0);
  let reach = min(rawReach, h * maxReachMult);
  let q = p + dir * reach;
  let sigma = max(
    1.5 + h * (0.45 + nocturne * 0.16) + reach * (0.15 + nocturne * 0.06),
    1.0,
  );
  return casterCoverage(q, caster, sigma);
}

// Evaluates one Gauss-Legendre horizon strip tap on the micro-textured z = 0 desk mat.
fn deskStripTap(
  p: vec2f,
  nDesk: vec3f,
  tapPos: vec3f,
  t: f32,
  weight: f32,
  vpSpan: f32,
  alpha: f32,
) -> vec3f {
  let lVec = tapPos - vec3f(p, 0.0);
  let lDist = length(lVec);
  let lDir = lVec / max(lDist, 0.0001);
  let ndl = max(dot(nDesk, lDir), 0.0);
  if (ndl <= 0.0) {
    return vec3f(0.0);
  }
  let atten = 1.0 / (1.0 + rigSafePow(lDist / (vpSpan * 0.44), 2.05));
  let halfVec = normalize(lDir + vec3f(0.0, 0.0, 1.0));
  let ndh = max(dot(nDesk, halfVec), 0.0);
  // Broad matte laminate GGX lobe (the baked roughness, ~0.62, a ~0.38)
  // catches a grazing sheen near the horizon strip without plastic shine.
  let a2 = alpha * alpha;
  let dDenom = ndh * ndh * (a2 - 1.0) + 1.0;
  let ggx = a2 / max(RIG_PI * dDenom * dDenom, 0.0001);
  let tint = mix(RIG_STRIP_COOL, RIG_STRIP_WARM, t) * vec3f(g.desk.zw, g.stripA.w);
  return tint * (weight * atten * (ndl * 0.048 + ggx * ndl * 0.015));
}

// Interleaved gradient noise dither (+/-0.6 LSB in 8-bit sRGB) prevents dark banding.
fn ignDither(fragCoord: vec2f) -> f32 {
  let n = fract(52.9829189 * fract(dot(fragCoord, vec2f(0.06711056, 0.00583715))));
  return (n - 0.5) * (1.2 / 255.0);
}

// Each full-width board starts at its own cut. Use the continuous footprint
// for mip selection, never the jump in UV at a glue line.
struct Oak {
  stock: vec4f,
  fibre: vec3f,
}

fn oakMap(p: vec2f, footprint: vec2f) -> Oak {
  let span = vec2f(g.stripB.w, g.stripB.w * 0.5);
  let inset = min(footprint.y * 0.75 / span.y, 0.0625);
  let uv = oakCoordinates(p, span, inset);
  // Retain pore detail through the browser's soft, prefiltered mip chain.
  let grad = footprint * 0.82 / span;
  let packed = textureSampleGrad(laminateTex, laminateSampler, uv.xy,
    vec2f(grad.x * uv.z, 0.0), vec2f(0.0, grad.y));
  let axis = textureSampleLevel(fibreTex, laminateSampler, uv.xy, 0.0).rgb;
  let tilt = (axis.xy * 255.0 - 128.0) / vec2f(512.0, 1280.0);
  return Oak(vec4f(packed.rgb / packed.a, packed.a), vec3f(tilt, axis.z));
}

// The lacquer levels the open pores. The ribbon underneath reflects about
// its own tilted axis, so neighbouring cuts peak at different light angles.
fn oakReflection(l: vec3f, slope: vec2f, fibre: vec3f, rough: f32) -> f32 {
  let h = normalize(l + vec3f(0.0, 0.0, 1.0));
  let axis = normalize(vec3f(1.0, fibre.xy));
  // Inside the finish the incident and outgoing rays make opposite
  // angles with a fibre at the peak of its scattering cone.
  let eta = 1.0 / 1.48;
  let internal = vec3f(l.xy * eta, sqrt(1.0 - eta * eta * (1.0 - l.z * l.z)));
  let mismatch = dot(axis, internal) + axis.z + slope.x * 0.32;
  let widthInv = mix(5.0, 14.0, fibre.z) * (1.45 - rough);
  let offset = mismatch * widthInv;
  let spread = offset * offset;
  let core = 1.0 / (1.0 + spread);
  let halo = 1.0 / (1.0 + 0.14 * spread);
  let ribbon = (0.065 * core + 0.028 * halo) * fibre.z * (1.0 - rough) / (1.0 + 3.0 * h.y * h.y);
  let coatTilt = h.xy + slope * 0.18;
  let width = mix(0.135, 0.24, rough);
  let coat = width / (width * width + dot(coatTilt, coatTilt));
  return (0.00155 * coat * coat + ribbon) * l.z;
}

@group(0) @binding(4) var oakShadow: texture_2d<f32>;
@group(0) @binding(5) var oakRoom: texture_2d<f32>;
@group(0) @binding(6) var waveLaminate: texture_2d<f32>;
@group(0) @binding(7) var liquidMap: texture_2d<f32>;

fn liquidSample(p: vec2f) -> vec2f {
  let uv = clamp(p, vec2f(0.5), g.wave.xy - 0.5) / vec2f(textureDimensions(liquidMap));
  return textureSampleLevel(liquidMap, laminateSampler, uv, 0.0).xz;
}

@fragment
fn fsOak(in: VertexOut) -> @location(0) vec4f {
  let halfTexel = 0.5 / vec2f(textureDimensions(oakShadow));
  let uv = clamp(in.screen / g.viewport.xy, halfTexel, 1.0 - halfTexel);
  let roomUV = (in.screen - g.viewport.xy * 0.5) / max(g.viewport.x, g.viewport.y) + 0.5;
  let room = textureSampleLevel(oakRoom, laminateSampler, clamp(roomUV, vec2f(0.002), vec2f(0.998)), 0.0).rgb;
  let visibility = textureSampleLevel(oakShadow, laminateSampler, uv, 0.0);
  if (g.wave.w == 0.0) {
    return shadeDesk(in, in.screen, visibility, room);
  }
  let q = in.screen / g.viewport.xy * g.wave.xy;
  // Differentiate across cells, not neighbouring Retina pixels: quantised
  // half-float times otherwise turn the narrow reflections into glitter.
  let a = liquidSample(q - vec2f(0.65,0.65));
  let b = liquidSample(q + vec2f(0.65,-0.65));
  let c = liquidSample(q + vec2f(-0.65,0.65));
  let d = liquidSample(q + vec2f(0.65,0.65));
  let field = (a + b + c + d) * 0.25;
  let dx = ((b - a) + (d - c)) * g.wave.x / (2.6 * g.viewport.x);
  let dy = ((c - a) + (d - b)) * g.wave.y / (2.6 * g.viewport.y);
  let slopeT = vec2f(dx.x, dy.x);
  let speed = max(length(slopeT), 0.45 / length(g.viewport.xy));
  let dist = (g.wave.z - field.x) / speed;
  let blend = smoothstep(-3.0, 3.0, dist * g.wave.w);
  let normal = slopeT / speed;
  let bend = (1.0 - smoothstep(0.0, 12.0, abs(dist))) * (0.65 + 0.1 * field.y);
  let oakPoint = in.screen + normal * bend;
  let oak = shadeDesk(in, oakPoint, visibility, room);
  let world = (in.screen - g.desk.xy) / max(g.light.w, 0.01);
  let sheet = textureSampleLevel(waveLaminate, laminateSampler, world / LAMINATE_TILE, 0.0);
  let slope = (sheet.xy * 255.0 - 128.0) / 127.0 * LAMINATE_MAX_SLOPE;
  let shadow = min((1.0 - visibility.w) * g.viewport.w * SHADOW_DEPTH, 1.0);
  let plain = finishDesk(in, normalize(vec3f(-slope, 1.0)), vec3f(1.0), slope,
    sheet.z, vec3f(0.0), visibility.w, visibility.rgb / max(shadow, 0.001), shadow, room, false);
  let base = mix(plain, oak, blend);
  let facing = 0.55 + 0.45 * dot(normal, vec2f(-0.6, -0.8));
  let line = 1.0 - smoothstep(0.0, 1.1, abs(dist));
  let glint = line * facing * visibility.w * mix(0.12, 0.018, g.nocturne.x);
  return mix(base, vec4f(1.0), glint);
}

// One frozen continuation behind the feathered viewport, not a second lamp loop.
@fragment
fn fsOakFlight(in: VertexOut) -> @location(0) vec4f {
  let offset = in.screen / g.viewport.xy - 0.5;
  let p = (offset * 5.0 + 0.5) * g.viewport.xy;
  let roomUV = (p - g.viewport.xy * 0.5) / max(g.viewport.x, g.viewport.y) + 0.5;
  let room = textureSampleLevel(oakRoom, laminateSampler, clamp(roomUV, vec2f(0.002), vec2f(0.998)), 0.0).rgb;
  // The three horizon samples sit outside the old view. Extend edge
  // illumination rather than flying over those samples as visible bulbs.
  let lightP = mix(p, clamp(p, vec2f(0.0), g.viewport.xy), g.nocturne.x);
  let colour = shadeDesk(VertexOut(in.position, lightP), p, vec4f(0.0, 0.0, 0.0, 1.0), room);
  let squared = offset * offset;
  let radius = dot(squared, squared);
  return colour * (1.0 - smoothstep(0.011, 0.0625, radius));
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  return shadeDesk(in, in.screen, deskVisibility(in.screen), vec3f(0.0));
}

@fragment
fn fsVisibility(in: VertexOut) -> @location(0) vec4f {
  return deskVisibility(in.screen);
}

fn shadeDesk(in: VertexOut, p: vec2f, visibility: vec4f, room: vec3f) -> vec4f {
  let scale = max(g.light.w, 0.01);
  let worldP = (p - g.desk.xy) / scale;
  let footprint = fwidth(worldP);
  let oak = g.stripB.w > 0.5;
  var slope: vec2f;
  var rough: f32;
  var wood = vec3f(1.0);
  var fibre = vec3f(0.0);
  if (oak) {
    let cut = oakMap(worldP, footprint);
    let sample = cut.stock;
    fibre = cut.fibre;
    slope = (sample.xy * 255.0 - 128.0) / OAK_SLOPE_SCALE;
    rough = 0.32 + (sample.a * 255.0 - 159.0) * (0.26 / 96.0);
    wood = oakAlbedo(sample.z);
  } else {
    let laminate = textureSample(laminateTex, laminateSampler, worldP / LAMINATE_TILE);
    slope = (laminate.xy * 255.0 - 128.0) / 127.0 * LAMINATE_MAX_SLOPE;
    rough = laminate.z;
  }
  let nDesk = normalize(vec3f(-slope.x, -slope.y, 1.0));
  // Keep the neutral desk flat in Normals, but show the oak's pore relief.
  if (abs(g.nocturne.w - 1.0) < 0.5) {
    return vec4f(rigNormalColor(select(vec3f(0.0, 0.0, 1.0), nDesk, oak)), 1.0);
  }
  // Albedo: no light, so no shadows. Height: the desk is z = 0. Occlusion
  // keeps the shadows, which are what it shows (below).
  if (abs(g.nocturne.w - 3.0) < 0.5) {
    return select(vec4f(0.0), vec4f(wood, 1.0), oak);
  }
  if (abs(g.nocturne.w - 5.0) < 0.5) {
    return vec4f(rigHeightColor(0.0), 1.0);
  }
  let transmission = visibility.w;
  let lampTint = visibility.rgb;
  let shadow = (1.0 - transmission) * g.viewport.w;
  let tinted = min(shadow * SHADOW_DEPTH, 1.0);
  return finishDesk(in, nDesk, wood, slope, rough, fibre, transmission, lampTint, tinted, room, oak);
}

fn deskVisibility(p: vec2f) -> vec4f {
  let lamp = g.light.xyz;
  let scale = max(g.light.w, 0.01);
  let count = min(u32(g.viewport.z + 0.5), MAX_DESK_CASTERS);
  let nocturne = clamp(g.nocturne.x, 0.0, 1.0);
  let maxReachMult = mix(1.6, 3.8, nocturne);
  let vpSpan = max(max(g.viewport.x, g.viewport.y), 1.0);
  let falloffSpan = mix(lamp.z * 1.9, vpSpan * 0.95, nocturne);

  var transmission = 1.0;
  var totalShadowAccum = 0.0;
  var glassShadowAccum = 0.0;
  var glassTintAccum = 0.0;
  var bounce = vec3f(0.0);

  for (var i = 0u; i < count; i++) {
    let caster = g.casters[i];
    if (caster.axes.w <= 0.001) {
      continue;
    }
    let hTop = caster.heights.y;
    if (hTop <= 0.1) {
      continue;
    }
    let hBottom = caster.heights.x;
    // Quick bounding-circle reject before evaluating SDF/erf.
    let maxReach = hTop * maxReachMult + 1.5 + hTop * (0.45 + nocturne * 0.16) + hTop * maxReachMult * 0.21;
    let boundR = length(caster.box.zw) + maxReach * 2.5 + 24.0 * scale;
    let deltaC = p - caster.box.xy;
    if (dot(deltaC, deltaC) > boundR * boundR) {
      continue;
    }
    // Outside six standard deviations fastErf has saturated in f32.
    // Reject the empty corners of the bounding circle before evaluating it.
    let extraLift = max(caster.heights.z, 0.0);
    let local = casterLocal(p, caster);
    let reachMax = hTop * maxReachMult;
    let sigmaMax = 1.5 + hTop * (0.45 + nocturne * 0.16) + reachMax * (0.15 + nocturne * 0.06);
    let contactMax = max(1.0, (CONTACT_BLUR + extraLift * CONTACT_SPREAD) * scale);
    let pad = max(reachMax + 6.0 * sigmaMax, 6.0 * contactMax);
    let edge = abs(local) - caster.box.zw;
    if (any(edge > vec2f(pad))) {
      continue;
    }
    let interior = all(edge < vec2f(-pad - caster.axes.z));

    let centerDist = length(caster.box.xy - lamp.xy);
    let falloff = 1.0 / (1.0 + pow(centerDist / max(falloffSpan, 1.0), 2.0));
    let rawOpacity = (0.1 + 0.16 * falloff) / (1.0 + hTop * 0.008) * mix(1.0, 2.35, nocturne);
    let flags = u32(caster.heights.w);
    let isGlass = (flags & 1u) != 0u;
    let isFolder = (flags & 2u) != 0u;
    let paper = (flags & 4u) != 0u;
    if (g.stripB.w > 0.5 && nocturne < 1.0 && (paper || (isFolder && caster.caustic.w > 0.0))) {
      let gap = max(0.0, sdRoundBox(local, caster.box.zw, caster.axes.z)) / scale;
      let lift = max(caster.heights.z, 0.0) / scale;
      let reach = select(16.0, 8.0, paper);
      let returnLight = (1.0 - smoothstep(0.0, reach, length(vec2f(gap, lift))))
        * min(caster.axes.w, 1.0) * (0.35 + 0.65 * falloff);
      let dye = caster.caustic.rgb;
      let chroma = dye - dot(dye, vec3f(0.213, 0.715, 0.072));
      bounce += select(chroma * 0.095, vec3f(0.026), paper) * returnLight;
    }

    var cov = 1.0;
    if (!interior) {
      cov = shadowCoverageAt(p, lamp, caster, hTop, maxReachMult, nocturne);
    }
    if (!interior && hTop - hBottom > 4.0 * scale) {
      let hMid = mix(hBottom, hTop, 0.45);
      cov = max(cov, shadowCoverageAt(p, lamp, caster, hMid, maxReachMult, nocturne));
      if (hBottom < 2.0 * scale) {
        cov = max(cov, shadowCoverageAt(p, lamp, caster, 2.0 * scale, maxReachMult, nocturne));
      }
    }
    let dirShadow = cov * rawOpacity * caster.axes.w * select(1.0, GLASS_TRANSMISSION_SCALE, isGlass);

    // Subtle ambient contact shadow under the caster's footprint.
    let contactBlur = (select(CONTACT_BLUR, 1.2, isFolder) + extraLift * CONTACT_SPREAD) * scale;
    let contactAlpha = select(CONTACT_OPACITY, 0.12, isFolder) * mix(1.0, 2.8, nocturne) * exp(-extraLift * CONTACT_FADE) * min(caster.axes.w, 1.0);
    var contactShadow = 0.0;
    if (contactAlpha > 0.003) {
      contactShadow = contactAlpha;
      if (!interior) {
        contactShadow *= casterCoverage(p, caster, max(contactBlur, 1.0));
      }
    }

    let combined = 1.0 - (1.0 - clamp(dirShadow, 0.0, 0.95)) * (1.0 - clamp(contactShadow, 0.0, 0.95));
    transmission *= 1.0 - combined;
    totalShadowAccum += combined;
    if (isGlass) {
      glassShadowAccum += dirShadow;
      // Smoothly tint the glass shadow's transmitted core emerald-green,
      // stronger where direct lamp light passes through the glass.
      glassTintAccum += dirShadow * (0.45 + 0.55 * falloff);
    }
  }

  let lampDist = length(p - lamp.xy);
  let lampNear = 1.0 / (1.0 + pow(lampDist / max(lamp.z * 1.6, 1.0), 2.0));
  let baseShadowTint = mix(SHADOW_TINT_FAR, SHADOW_TINT_NEAR, lampNear);
  var lampTint = baseShadowTint;
  if (glassShadowAccum > 0.0001) {
    let denom = max(totalShadowAccum, 0.0001);
    let tintMix = clamp(glassTintAccum / denom, 0.0, 1.0);
    lampTint = mix(baseShadowTint, GLASS_SHADOW_TINT, tintMix);
  }
  if (g.stripB.w > 0.5 && !RELIEF_ONLY) {
    // Oak's half-resolution target carries the additive part of the
    // composite, so bounce can reach past a shadow without another pass.
    let coverage = min((1.0 - transmission) * g.viewport.w * SHADOW_DEPTH, 1.0);
    lampTint = lampTint * coverage + clamp(bounce, vec3f(-0.018), vec3f(0.022)) * transmission;
  }
  return vec4f(lampTint, transmission);
}

fn finishDesk(in: VertexOut, nDesk: vec3f, wood: vec3f, slope: vec2f, rough: f32,
              fibre: vec3f, transmission: f32, lampTint: vec3f, tinted: f32, room: vec3f, oak: bool) -> vec4f {
  let p = in.screen;
  let lamp = g.light.xyz;
  let nocturne = clamp(g.nocturne.x, 0.0, 1.0);
  let nocturneGlow = max(g.nocturne.y, 0.0);
  let vpSpan = max(max(g.viewport.x, g.viewport.y), 1.0);
  // The relief under the lamp: the light on a tilted patch over the light on
  // flat desk. Overhead it all but vanishes; a low lamp brings it up.
  let toLamp = normalize(lamp - vec3f(p, 0.0));
  let relief = clamp(dot(nDesk, toLamp) / max(toLamp.z, 0.05) - 1.0, -0.2, 0.2) * transmission * g.viewport.w;
  let darken = max(-relief, 0.0);
  let brighten = max(relief, 0.0) * (1.0 - tinted);
  var lampOut = vec4f(
    lampTint * tinted + LAMINATE_DAY_ALBEDO * brighten,
    1.0 - (1.0 - tinted) * (1.0 - darken),
  );
  // Occlusion: a white desk under its shadows in grey, day or night (the
  // dark Nocturne desk hid them).
  if (abs(g.nocturne.w - 4.0) < 0.5) {
    return vec4f(vec3f(1.0 - tinted), 1.0);
  }
  if (oak && !RELIEF_ONLY && nocturne < 1.0) {
    let key = oakReflection(toLamp, slope, fibre, rough);
    let panel = normalize(vec3f(g.viewport.xy * vec2f(0.13, -0.24) - p, vpSpan * 0.84));
    let fill = oakReflection(panel, slope, fibre, rough);
    let satin = room.b * (0.058 - 0.065 * rough);
    let sheen = (key + room.r * 0.45 * fill + satin) * transmission;
    // Beyond the paused viewport, let broad room light take over from
    // the point key before the grazing relief saturates.
    let outside = max(abs(p / g.viewport.xy - 0.5) - 0.5, vec2f(0.0));
    let keyWeight = 1.0 - smoothstep(0.0, 0.7, max(outside.x, outside.y));
    let lit = wood * (0.938 + 0.078 * room.r + relief * 0.56 * keyWeight) + sheen;
    let day = lit * (1.0 - tinted) + lampTint;
    lampOut = vec4f(min(day, vec3f(1.0)) * g.viewport.w, g.viewport.w);
  }
  if (nocturne <= 0.001) {
    return lampOut;
  }

  // The baked laminate, world-locked: rougher patches scatter a touch more.
  let albedoGrain = 1.0 + (rough - 0.62) * 0.3;
  let alpha = rough * rough;

  // 3-point Gauss-Legendre grazing sheen from the world horizon strip [stripA, stripB],
  // falling off cleanly into deep #06070a void across the desk.
  let sA = g.stripA.xyz;
  let sB = g.stripB.xyz;
  let tap0 = mix(sA, sB, 0.11270167);
  let tap1 = mix(sA, sB, 0.5);
  let tap2 = mix(sA, sB, 0.88729833);
  let glowGain = 0.72 + 0.28 * clamp(nocturneGlow, 0.0, 2.0);
  let deskGraze = (
    deskStripTap(p, nDesk, tap0, 0.11270167, 0.27777778, vpSpan, alpha) +
    deskStripTap(p, nDesk, tap1, 0.5, 0.44444444, vpSpan, alpha) +
    deskStripTap(p, nDesk, tap2, 0.88729833, 0.27777778, vpSpan, alpha)
  ) * glowGain;

  var deskHdr =
    NOCTURNE_VOID_LINEAR * albedoGrain * (0.24 + 0.76 * transmission) +
    deskGraze * albedoGrain * transmission;
  if (oak) {
    // Cool skylight balances the warm stock. Only the strip brings its hue back.
    let grain = wood.g / 0.805;
    let sky = vec3f(0.0086, 0.0098, 0.012) * (0.94 + 1.35 * room.g) * grain * grain * grain;
    let reflectance = mix(vec3f(grain), wood * wood, 0.32);
    let direction = normalize(tap1 - vec3f(p, 0.0));
    let across = 1.0 - abs(dot(direction, normalize(vec3f(1.0, fibre.xy))));
    let glint = oakReflection(direction, slope, fibre, rough);
    deskHdr = sky * (0.22 + 0.78 * transmission)
      + deskGraze * (reflectance * (1.2 + 0.45 * across) + 0.18 + 12.0 * glint) * transmission;
  }

  let dither = vec3f(ignDither(in.position.xy));
  let nocturneColor = clamp(
    rigToneMapLinearToSrgb(deskHdr) + dither,
    vec3f(0.0),
    vec3f(1.0),
  );
  // Premultiplied output strictly satisfies 0 <= rgb <= alpha on all compositors.
  let nocturneOut = vec4f(nocturneColor * g.viewport.w, g.viewport.w);
  return mix(lampOut, nocturneOut, nocturne);
}
