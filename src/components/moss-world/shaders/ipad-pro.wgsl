import { Frame } from "./frame-struct.wgsl";
// @common-math

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var ipadTex: texture_2d<f32>;
@group(0) @binding(2) var curTex: texture_2d<f32>;
@group(0) @binding(3) var prevTex: texture_2d<f32>;
@group(0) @binding(4) var anisoSamp: sampler;
@group(0) @binding(5) var linSamp: sampler;
@group(0) @binding(6) var cloudTex: texture_2d<f32>;
// Baked in the beauty's framing: albedo (sRGB) with AO in alpha, and the
// surface: shading normal xy (x right, y down), roughness, metallic.
@group(0) @binding(7) var ipadAlbedoTex: texture_2d<f32>;
@group(0) @binding(8) var ipadSurfaceTex: texture_2d<f32>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f,
  @location(1) layerInfo: vec2f, // x: layerFrac [0..1], y: isFront (0 or 1)
};

const IPAD_SLICES: u32 = 18u;
const IPAD_THICKNESS_PX: f32 = 24.0; // tactile 3D machined Space Black aluminum slab depth

@vertex
fn vs_main(
  @builtin(vertex_index) i: u32,
  @builtin(instance_index) iid: u32
) -> VOut {
  let corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0)
  );
  let spriteHalf = frame.ipadSprite.xy;
  let local = corners[i] * spriteHalf;
  let ipadScale = max(frame.ipadTilt.z, 0.01);
  let isFront = select(0.0, 1.0, iid == IPAD_SLICES - 1u);
  let layerFrac = f32(iid) / f32(IPAD_SLICES - 1u);
  let zLocal = (layerFrac - 1.0) * IPAD_THICKNESS_PX;

  // Apply resting in-plane rotation, then smooth 3D pitch/yaw tilt toward cursor!
  let c = frame.ipadTransform.z;
  let s = frame.ipadTransform.w;
  let rx = (local.x * c - local.y * s) * ipadScale;
  let ry = (local.x * s + local.y * c) * ipadScale;
  let rz = zLocal * ipadScale;

  let tiltX = frame.ipadTilt.x;
  let tiltY = frame.ipadTilt.y;
  let cx = cos(tiltX);
  let sx = sin(tiltX);
  let y1 = ry * cx - rz * sx;
  let z1 = ry * sx + rz * cx;

  let cy = cos(tiltY);
  let sy = sin(tiltY);
  let x2 = rx * cy + z1 * sy;
  let z2 = -rx * sy + z1 * cy;

  // True homogeneous 3D camera perspective projection (real clip-space w -> hardware
  // perspective-correct interpolation of local, eliminating diagonal rubber/affine warp!).
  let wClip = max(1320.0 - z2, 320.0) / 1320.0;
  let parallaxWorld = frame.ipadSprite.zw;
  let transitionOffset = vec2f(0.0, frame.transition.w);
  let world = frame.ipadTransform.xy + parallaxWorld + transitionOffset + vec2f(x2, y1) / wClip;
  let ndc = worldToNdc(world);

  var o: VOut;
  o.pos = vec4f(ndc * wClip, 0.0, wClip);
  o.local = local;
  o.layerInfo = vec2f(layerFrac, isFront);
  return o;
}

const OBSIDIAN = vec3f(0.0157, 0.0196, 0.0275); // #040507
const IPAD_SUN_GLINT = 0.12;
const IPAD_SUN_RISE = 0.85; // z of the light's direction over its (unit) ground vector
const IPAD_NIGHT_AMBIENT = vec3f(0.12, 0.155, 0.26);
const IPAD_MOON = vec3f(0.42, 0.50, 0.70);

struct IpadSurface {
  albedo: vec3f,
  ao: f32,
  n: vec3f,
  rough: f32,
  metal: f32,
};

fn ipadSurfaceFrom(albedoAo: vec4f, surf: vec4f) -> IpadSurface {
  let xy = surf.xy * 2.0 - 1.0;
  var s: IpadSurface;
  s.albedo = albedoAo.rgb;
  s.ao = albedoAo.a;
  s.n = normalize(vec3f(xy, sqrt(max(1.0 - dot(xy, xy), 0.0))));
  s.rough = max(surf.z, 0.04);
  s.metal = surf.w;
  return s;
}

// The scene's sun (the moon at night) in the iPad's own frame, y down.
fn ipadLightLocal() -> vec3f {
  let sun2 = normalize(frame.worldSun.zw);
  let c = frame.ipadTransform.z;
  let s = frame.ipadTransform.w;
  let ground = vec2f(sun2.x * c + sun2.y * s, -sun2.x * s + sun2.y * c);
  return normalize(vec3f(ground, IPAD_SUN_RISE));
}

// GGX specular for a viewer straight above, tinted by metal.
fn ipadGlint(s: IpadSurface, l: vec3f) -> vec3f {
  let h = normalize(l + vec3f(0.0, 0.0, 1.0));
  let ndh = max(dot(s.n, h), 0.0);
  let ndl = max(dot(s.n, l), 0.0);
  let a2 = pow(s.rough, 4.0);
  let d = a2 / (PI * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0));
  let f0 = mix(vec3f(0.04), s.albedo, s.metal);
  return f0 * min(d, 6.0) * ndl * 0.25 * s.ao;
}

fn ipadNightLit(s: IpadSurface, l: vec3f, env: vec3f) -> vec3f {
  let diffuse = s.albedo * (1.0 - s.metal) * (IPAD_NIGHT_AMBIENT + IPAD_MOON * max(dot(s.n, l), 0.0) * 0.35);
  // Metal has no diffuse: it shows the dim sky it faces, and the moon.
  let sheen = s.albedo * s.metal * (IPAD_NIGHT_AMBIENT * 2.2 + env * 0.3);
  return (diffuse + sheen) * s.ao + ipadGlint(s, l) * IPAD_MOON;
}

// The screenshot covers the screen's top media box (MOSS_MEDIA_BOX, in
// frame.theme.yz as world px: its inset and its foot), cropped to it; the rest
// of the screen is solid obsidian under the DOM title and blurb. The picture's four corners take the screen's own radius
// (frame.ipadBody.z), so its top ones sit exactly in the screen's corners.
// Changing slides pages the pictures sideways as one strip,
// SLIDE_GAP apart, as the iOS Photos app does.
const SLIDE_GAP: f32 = 20.0;

// The picture at screen uv (already shifted for paging): rgb, and how much of
// the pixel it covers.
fn sampleScreenMedia(
  tex: texture_2d<f32>,
  uv: vec2f,
  fit: vec2f,
  hasTex: f32,
  screenHalf: vec2f
) -> vec4f {
  let screenSize = screenHalf * 2.0;
  let inset = frame.theme.y / screenSize;
  let mediaUv = vec4f(inset, 1.0 - inset.x, frame.theme.z / screenSize.y);
  let boxSize = mediaUv.zw - mediaUv.xy;
  let boxUv = (uv - mediaUv.xy) / boxSize;
  let texUv = (boxUv - vec2f(0.5)) * fit + vec2f(0.5);
  let sharp = textureSample(tex, anisoSamp, clamp(texUv, vec2f(0.001), vec2f(0.999))).rgb;
  let screenPx = screenHalf * 2.0;
  let boxCenterPx = ((mediaUv.xy + mediaUv.zw) * 0.5 - vec2f(0.5)) * screenPx;
  let imageHalfPx = min(boxSize * screenHalf / fit, boxSize * screenHalf);
  let dImage = sdRoundBox((uv - vec2f(0.5)) * screenPx - boxCenterPx, imageHalfPx, frame.ipadBody.z);
  let inside = 1.0 - smoothstep(-0.6, 0.6, dImage);
  return vec4f(sharp, inside * hasTex);
}

// The media box itself, standing still while the pictures page through it:
// a window with the same rounded corners, so a picture cut by the box's side
// mid-swipe keeps round corners there too.
fn mediaWindow(uv: vec2f, screenHalf: vec2f) -> f32 {
  let screenPx = screenHalf * 2.0;
  let top = frame.theme.y;
  let foot = frame.theme.z;
  let center = vec2f(0.0, (top + foot) * 0.5 - screenHalf.y);
  let boxHalf = vec2f(screenHalf.x - top, (foot - top) * 0.5);
  let d = sdRoundBox((uv - vec2f(0.5)) * screenPx - center, boxHalf, frame.ipadBody.z);
  return 1.0 - smoothstep(-0.6, 0.6, d);
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let ipadOpacity = clamp(frame.ipadTilt.w, 0.0, 1.0);
  let local = in.local;
  let spriteHalf = frame.ipadSprite.xy;
  let spriteUv = local / (spriteHalf * 2.0) + vec2f(0.5);

  let screenHalf = frame.ipadHalf.xy;
  let screenCorner = frame.ipadBody.z;
  let glassHalf = frame.ipadHalf.zw;
  let glassCorner = frame.ipadBody.w;

  let uv = local / (screenHalf * 2.0) + vec2f(0.5);
  let slideMix = clamp(frame.screenFlags.z, 0.0, 1.0);
  let slideDir = frame.screenFlags.w;
  // One page: a picture's width plus the gap. Next (slideDir 1) comes in
  // from the right and pushes the old one out to the left.
  let page = 1.0 + SLIDE_GAP / max(screenHalf.x * 2.0, 1.0);
  let curUv = uv - vec2f(slideDir * page * (1.0 - slideMix), 0.0);
  let prevUv = uv + vec2f(slideDir * page * slideMix, 0.0);

  // Sample textures in uniform control flow for anisotropic mipmapping.
  let spriteUvC = clamp(spriteUv, vec2f(0.0005), vec2f(0.9995));
  let bakedIpad = textureSample(ipadTex, anisoSamp, spriteUvC);
  let ipadAlbedo = textureSample(ipadAlbedoTex, anisoSamp, spriteUvC);
  let ipadSurface = textureSample(ipadSurfaceTex, anisoSamp, spriteUvC);
  let curMedia = sampleScreenMedia(curTex, curUv, frame.slide.xy, frame.screenFlags.x, screenHalf);
  let prevMedia = sampleScreenMedia(prevTex, prevUv, frame.slide.zw, frame.screenFlags.y, screenHalf);
  // Sample live sky & rolling clouds right behind and around the iPad for real environmental fusion!
  let screenUv = clamp(in.pos.xy / max(frame.viewportCam.xy, vec2f(1.0)), vec2f(0.002), vec2f(0.998));
  let envCloud = textureSampleLevel(cloudTex, linSamp, screenUv, 0.0).rgb;
  let reflUv = clamp(vec2f(1.0 - screenUv.x, screenUv.y) * 0.85 + vec2f(0.075, 0.05), vec2f(0.002), vec2f(0.998));
  let envRefl = textureSampleLevel(cloudTex, linSamp, reflUv, 0.0).rgb;

  if (ipadOpacity < 0.002) {
    discard;
  }

  let aa = max(0.65 / max(frame.scaleTime.x, 0.5), 0.30);
  let dBody = sdRoundBox(local, frame.ipadBody.xy, glassCorner + 1.0);
  let dGlass = sdRoundBox(local, glassHalf, glassCorner);
  let dScreen = sdRoundBox(local, screenHalf, screenCorner);

  let fallbackAlpha = 1.0 - smoothstep(-aa, aa, dBody);
  let chassisAlpha = mix(fallbackAlpha, bakedIpad.a, frame.screenStyle.w);
  if (chassisAlpha < 0.003) {
    discard;
  }

  let layerFrac = in.layerInfo.x;
  let isFront = in.layerInfo.y;

  // --- Extruded 3D Space Black anodized CNC aluminum side wall (instances 0..16) ---
  // Hollow out the interior (only extrude the outer perimeter rim) to avoid ~90% overdraw
  // and prevent interior medial-axis bleed-through while fading in/out during Ascent/Descent.
  if (isFront < 0.5) {
    if (dBody < -8.0) {
      discard;
    }
    let sideFade = smoothstep(0.55, 1.0, ipadOpacity);
    if (sideFade < 0.003) {
      discard;
    }
    let nRim = sdRoundBoxNormal(local, frame.ipadBody.xy, glassCorner + 1.0, 1.2);
    let sun2 = normalize(frame.worldSun.zw);
    let c = frame.ipadTransform.z;
    let s = frame.ipadTransform.w;
    let sunLocal = vec2f(sun2.x * c + sun2.y * s, -sun2.x * s + sun2.y * c);
    let keySpec = pow(max(0.0, dot(nRim, sunLocal)), 2.0);
    let skyBounce = 0.5 + 0.5 * dot(nRim, normalize(vec2f(-0.35, -0.94)));
    // Subtle anodized brushed-metal band across the thickness + crisp top/bottom CNC chamfers!
    let depthShade = mix(0.60, 1.15, layerFrac);
    let topChamfer = smoothstep(0.82, 1.0, layerFrac) * 0.22;
    let botChamfer = (1.0 - smoothstep(0.0, 0.16, layerFrac)) * 0.10;
    var sideCol = vec3f(0.145, 0.160, 0.185) * depthShade * (0.72 + 0.45 * skyBounce);
    sideCol += vec3f(0.46, 0.52, 0.62) * keySpec * (0.40 + 0.60 * layerFrac);
    sideCol += vec3f(0.20, 0.34, 0.56) * (1.0 - layerFrac) * 0.28;
    sideCol += vec3f(0.80, 0.88, 0.98) * (topChamfer + botChamfer);
    sideCol *= mix(vec3f(1.0), vec3f(0.35, 0.43, 0.62), frame.theme.x);
    let a = chassisAlpha * sideFade;
    return vec4f(clamp(sideCol, vec3f(0.0), vec3f(1.0)) * a, a);
  }

  // --- Front face: Cycles-baked Space Black chassis fused physically into the live sky & clouds! ---
  let fallbackChassis = mix(vec3f(0.14, 0.15, 0.17), OBSIDIAN, 1.0 - smoothstep(-aa, aa, dGlass));
  let surfaceBake = ipadSurfaceFrom(ipadAlbedo, ipadSurface);
  let lightLocal = ipadLightLocal();
  // By day the path-traced studio render stands as baked, with only the
  // live sun's glint added; at night the same surfaces are lit afresh by the
  // moon and the sky instead of dimming the daylight render (whose studio
  // highlights read as daylight on dark glass).
  let dayChassis = bakedIpad.rgb + ipadGlint(surfaceBake, lightLocal) * IPAD_SUN_GLINT;
  let nightChassis = ipadNightLit(surfaceBake, lightLocal, envCloud);
  let bakedChassis = mix(dayChassis, nightChassis, frame.theme.x);
  let dimmedFallback = fallbackChassis * mix(vec3f(1.0), vec3f(0.38, 0.46, 0.65), frame.theme.x);
  var chassisCol = mix(dimmedFallback, bakedChassis, frame.screenStyle.w);

  // 1. Real-time sky & sunlit-cloud ambient bounce + optical light-wrap kissing the Space Black aluminum chamfer!
  let rimBand = smoothstep(-9.0, 0.0, dBody);
  let outerHalation = smoothstep(-4.0, 0.5, dBody);
  let envLuma = luminance(envCloud);
  let skyTint = mix(
    mix(vec3f(0.32, 0.58, 0.96), vec3f(0.96, 0.98, 1.0), smoothstep(0.45, 0.92, envLuma)),
    envCloud,
    frame.theme.x
  );
  chassisCol += envCloud * rimBand * 0.16 + skyTint * outerHalation * (0.08 + 0.18 * envLuma);

  let inScreen = 1.0 - smoothstep(-aa, aa, dScreen);
  let mediaMask = mediaWindow(uv, screenHalf);
  let paged = mix(
    mix(OBSIDIAN, prevMedia.rgb, prevMedia.a * mediaMask),
    curMedia.rgb,
    curMedia.a * mediaMask
  );
  var screenColor = paged * frame.screenStyle.x;

  var surface = mix(chassisCol, screenColor, inScreen);

  // 2. Live drifting sky & rolling clouds reflected softly across the laminated cover glass!
  let inGlass = 1.0 - smoothstep(-aa, aa, dGlass);
  let normLocal = local / max(glassHalf, vec2f(1.0));
  let fresnelCorner = clamp(0.35 + 0.65 * pow(length(normLocal) * 0.72, 1.6), 0.0, 1.0);
  let diagSweep = smoothstep(0.02, 0.94, 0.52 - dot(normLocal, vec2f(0.54, 0.84)) * 0.48);
  // Subtle reflection over the active screen (never washes out content), crisper over the obsidian bezel!
  let reflStrength = mix(0.095, 0.026, inScreen);
  // Only glossy surfaces mirror the sky: the cover glass, not the bead-blasted
  // aluminium around it (the bake's roughness, where it has loaded).
  let glossy = mix(1.0, 1.0 - smoothstep(0.06, 0.3, surfaceBake.rough), frame.screenStyle.w);
  surface += envRefl * (0.45 + 0.55 * diagSweep) * fresnelCorner * reflStrength * inGlass * glossy;

  // 3. Delicate high-altitude atmospheric vapor kiss along the outer chassis edge (keeps screen crisp!).
  let cornerDist = smoothstep(-28.0, 2.0, dBody);
  let wisp = fbm2((local + vec2f(-frame.scaleTime.y * 18.0, -frame.scaleTime.y * 8.0)) / 180.0);
  let mistKiss = cornerDist * (1.0 - inScreen * 0.92) * smoothstep(0.48, 0.85, wisp) * smoothstep(0.42, 0.90, envLuma) * 0.16;
  surface = mix(surface, mix(envCloud, vec3f(1.0), 0.35), mistKiss);

  let a = chassisAlpha * ipadOpacity;
  return vec4f(clamp(surface, vec3f(0.0), vec3f(1.0)) * a, a);
}
