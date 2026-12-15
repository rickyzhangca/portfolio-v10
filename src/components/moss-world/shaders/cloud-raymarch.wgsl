import { Frame } from "./frame-struct.wgsl";
// @common-math

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var cloudVol: texture_3d<f32>;
@group(0) @binding(2) var<storage, read> wakeField: array<vec4f>;
@group(0) @binding(3) var repeatSamp: sampler;
@group(0) @binding(4) var cloudDetail: texture_3d<f32>;
@group(0) @binding(5) var sunlight: texture_3d<f32>;
@group(0) @binding(6) var sunlightOut: texture_storage_3d<rgba8unorm, write>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

struct CloudMrtOut {
  @location(0) color: vec4f,
  @location(1) flow: vec4f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VOut;
  o.pos = vec4f(xy * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(xy.x, 1.0 - xy.y);
  return o;
}

fn sampleWake(world: vec2f) -> vec2f {
  let uv = clamp(world / max(frame.worldSun.xy, vec2f(1.0)), vec2f(0.0), vec2f(0.9999));
  let gw = frame.screenStyle.y;
  let gh = frame.screenStyle.z;
  let fc = uv * vec2f(gw, gh) - vec2f(0.5);
  let i0 = vec2i(floor(fc));
  let f = fract(fc);
  let maxX = i32(gw) - 1;
  let maxY = i32(gh) - 1;
  let x0 = u32(clamp(i0.x, 0, maxX));
  let x1 = u32(clamp(i0.x + 1, 0, maxX));
  let y0 = u32(clamp(i0.y, 0, maxY));
  let y1 = u32(clamp(i0.y + 1, 0, maxY));
  let stride = u32(gw);
  let w00 = wakeField[y0 * stride + x0].xy;
  let w10 = wakeField[y0 * stride + x1].xy;
  let w01 = wakeField[y1 * stride + x0].xy;
  let w11 = wakeField[y1 * stride + x1].xy;
  return mix(mix(w00, w10, f.x), mix(w01, w11, f.x), f.y);
}

// Colossal close-up cloud deck far beneath the floating iPad (z in [0, 420], iPad high above at z = 560!).
const EXTRA_DEPTH = MOSS_EXTRA_DEPTH;
const CLOUD_Z_MAX = MOSS_CLOUD_TOP_Z;
const IPAD_ALT_Z = MOSS_IPAD_ALTITUDE;
const FLIGHT_EYE_DIST = MOSS_FLIGHT_EYE_DISTANCE;
// Within this distance of the eye the vapour thins into eddies (world px), so
// flying through a crown shows structured mist instead of a flat white wall.
const NEAR_FOG_LO = 8.0;
const NEAR_FOG_HI = 110.0;
// How much of the eye's fine vapour octaves this pixel's density carries (set per pixel).
var<private> microDetail: f32 = 0.0;

// Keep the original crown and base profiles. The new interior uses real
// world Z for every noise octave, not a stretched copy of the old texture.
fn cloudHeight(z: f32) -> f32 {
  let bottom = -EXTRA_DEPTH * microDetail;
  return clamp(max(z, min(0.36 * CLOUD_Z_MAX, z - bottom)) / CLOUD_Z_MAX, 0.0, 1.0);
}

// Even a solid shape needs heightProfile > 1 - coverage. Bound the tallest
// crown (cloudTop = 1); wake only subtracts and the interior blends toward 0.75.
const COVERAGE_BASE = 0.28;
const COVERAGE_RANGE = 0.60;
const COVERAGE_CAP = 0.96;
const BANK_COVERAGE = 0.75;
const CROWN_START = 0.52;
const DECK_CEILING = 0.90;
const RUSH_CEILING = 0.95;
const_assert smoothstep(CROWN_START, 1.0, DECK_CEILING) > max(BANK_COVERAGE, COVERAGE_BASE + COVERAGE_RANGE);
const_assert smoothstep(CROWN_START, 1.0, RUSH_CEILING) > max(BANK_COVERAGE, COVERAGE_CAP);

fn cloudCeiling(rush: f32) -> f32 {
  return select(RUSH_CEILING, DECK_CEILING, rush == 0.0);
}

// Evaluates 3D rolling cumulus density at world position p (z = altitude in [0, 420]).
// All scales advect coherently with the air mass (no stationary clearing holes or mismatched
// stencil speeds), while divergence-free 3D curl noise sculpts turbulent cauliflower crowns.
fn sampleCloudDensity(p: vec3f, t: f32, wake: vec2f, detailLevel: bool, edgeRush: f32, ascentZ: f32) -> f32 {
  let h = cloudHeight(p.z);
  if (h <= 0.001 || h >= cloudCeiling(edgeRush)) {
    return 0.0;
  }

  let wind = frame.windDt.xy;
  let drift = wind * (t * 24.0);
  let shearShift = wind * (h * 72.0);
  let wakePush = wake * smoothstep(0.18, 0.94, h) * 1.45;

  // Macro weather coverage advects at the exact same wind speed as cloud bodies so clouds
  // never spawn out of empty sky or dissolve against an invisible boundary.
  let covCoord = vec3f((p.xy - drift) / 3600.0, (p.z + ascentZ) * 0.00025 - t * 0.0012);
  let covSample = textureSampleLevel(cloudVol, repeatSamp, covCoord, 0.0);
  let covNorm = smoothstep(0.14, 0.62, covSample.r);
  var coverage = clamp(COVERAGE_BASE + COVERAGE_RANGE * covNorm + edgeRush - length(wake) * 0.0014 * h, 0.10, COVERAGE_CAP);

  // Vary cloud top altitude organically across the sky (low wispy shelves beside tall domes).
  let cloudTop = mix(0.62, 1.0, smoothstep(0.22, 0.78, covSample.g));
  let heightProfile = smoothstep(0.0, 0.13, h) * (1.0 - smoothstep(cloudTop * CROWN_START, cloudTop, h));
  if (heightProfile <= 0.001) {
    return 0.0;
  }

  let xy = p.xy - drift - shearShift - wakePush;
  let boilZ = (p.z + ascentZ) * 0.00145 - t * 0.0038;
  // Smaller, independent lobes in the extended core leave gaps between
  // successive banks instead of a solid wall at the scale of the distant sky.
  let interior = microDetail * (1.0 - smoothstep(140.0, 265.0, p.z));
  let baseCoord = vec3f(xy / 2100.0, boilZ);
  var shape = textureSampleLevel(cloudVol, repeatSamp, baseCoord, 0.0);
  if (interior > 0.0) {
    let bank = textureSampleLevel(cloudVol, repeatSamp, vec3f(xy / 330.0, boilZ * 1.8), 0.0);
    coverage = mix(coverage, BANK_COVERAGE, interior);
    shape = mix(shape, bank, interior);
  }

  // Sculpted Nubis Perlin-Worley cumulus carving.
  let baseFbm = shape.g * 0.625 + shape.b * 0.25 + shape.a * 0.125;
  var d = remap(shape.r, -(1.0 - baseFbm) * 0.45, 1.0, 0.0, 1.0);
  d = remap(d * heightProfile, 1.0 - coverage, 1.0, 0.0, 1.0);

  if (detailLevel && d > 0.003) {
    // Divergence-free 3D curl warp rides strictly with the cloud mass (no sliding-stencil drift).
    let curlSample = textureSampleLevel(cloudDetail, repeatSamp, vec3f(xy / 1280.0, boilZ * 0.9 + 0.17), 0.0);
    let curlVec = (curlSample.ba * 2.0 - 1.0) * mix(36.0, 96.0, h);
    let warpedXy = xy + curlVec;
    // Two-scale cauliflower erosion: medium billow turrets (~480 px) + crisp micro-puffs (~165 px).
    let detMed = textureSampleLevel(cloudDetail, repeatSamp, vec3f(warpedXy / 480.0, boilZ * 1.55 + 0.37), 0.0);
    let detFine = textureSampleLevel(cloudDetail, repeatSamp, vec3f(warpedXy / 165.0, boilZ * 2.6 + 0.71), 0.0);
    var detailFbm = mix(detMed.r, detMed.g, smoothstep(0.25, 0.85, h) * 0.45) * 0.64 + detFine.g * 0.36;
    var clump = 1.0;
    if (microDetail > 0.001) {
      // The eye gets close enough that a screen spans tens of px. Finer
      // octaves, as deep as they are wide, give it vapour to fly through
      // (the octaves above are stretched in z and barely change in a descent).
      let microP = vec3f(warpedXy, p.z - t * 3.0);
      let m1 = textureSampleLevel(cloudDetail, repeatSamp, microP / 58.0 + vec3f(0.13, 0.41, 0.0), 0.0);
      let m2 = textureSampleLevel(cloudDetail, repeatSamp, microP / 21.0 + vec3f(0.57, 0.09, 0.0), 0.0);
      let micro = m1.r * 0.65 + m2.g * 0.35;
      detailFbm = mix(detailFbm, detailFbm * 0.58 + micro * 0.42, microDetail);
      // Erosion only reaches the edges; inside a crown the drops still
      // gather in clumps and thin between them, which the eye flies through.
      clump = mix(1.0, mix(0.12, 1.55, smoothstep(0.42, 0.82, micro)), microDetail);
    }
    // Feather cloud undersides into wisps while carving crisp cauliflower turrets on upper crowns.
    let heightErode = mix(1.0 - detailFbm, detailFbm, (1.0 - smoothstep(0.0, 0.24, h)) * 0.22);
    let erodeWeight = mix(0.30, 0.56, h);
    d = remap(d, heightErode * erodeWeight, 1.0, 0.0, 1.0) * clump;
  }

  return max(d, 0.0);
}

// Height-aware aerial shadow cast by the floating iPad onto the rolling cumulus clouds below!
fn ipadCloudShadow(p: vec3f, sun3: vec3f) -> f32 {
  let dz = IPAD_ALT_Z - p.z;
  if (dz <= 0.0) {
    return 1.0;
  }
  let tHit = dz / max(sun3.z, 0.25);
  let hitWorld = p.xy + sun3.xy * (tHit * 0.36);
  let local = toIpadLocal(hitWorld);
  // Taller cloud crowns closer to the iPad catch a crisper shadow; deeper troughs catch a softer penumbra.
  let soft = 28.0 + dz * 0.14;
  let dBody = sdRoundBox(local, frame.ipadBody.xy * 0.84, frame.ipadBody.w * 0.84);
  return smoothstep(-soft * 0.35, soft, dBody);
}

// Dual-lobe Henyey-Greenstein phase function for crisp backlit silver-lining & forward scatter.
fn hgPhase(cosTheta: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.05), 1.5));
}

// Interleaved Gradient Noise (Jimenez 2014): blue-noise-like spatial distribution without per-frame white-noise flicker.
fn ign(p: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}

// 3-octave Frostbite/Wrenninge multi-scattering approximation tuned for crisp sunlit cumulus relief.
fn multiScatterSun(tau: f32, cosTheta: f32) -> f32 {
  var acc = 0.0;
  var a = 1.0;
  var b = 1.0;
  var c = 1.0;
  for (var oct = 0; oct < 3; oct++) {
    let phaseOct = mix(hgPhase(cosTheta, 0.62 * c), hgPhase(cosTheta, -0.25 * c), 0.30);
    acc += a * phaseOct * exp(-tau * b);
    a *= 0.44;
    b *= 0.44;
    c *= 0.50;
  }
  return acc * 5.2;
}

fn cloudVisibility(p: vec3f, sun: vec3f, t: f32, wake: vec2f, rush: f32, z: f32) -> vec2f {
  let distances = array<f32, 6>(12.0, 28.0, 58.0, 104.0, 172.0, 272.0);
  let weights = array<f32, 6>(0.44, 0.54, 0.72, 0.92, 1.12, 1.32);
  var depth = 0.0;
  for (var j = 0; j < 6; j++) {
    let sp = p + sun * distances[j];
    if (sp.z > CLOUD_Z_MAX * cloudCeiling(rush)) { break; }
    depth += sampleCloudDensity(sp, t, wake, j == 0, rush, z) * weights[j];
  }
  let sky = sampleCloudDensity(p + vec3f(0.0, 0.0, 46.0), t, wake, false, rush, z);
  return vec2f(depth, sky);
}

// At rest, allow for the oblique rays beyond the viewport. In the lower
// cone, bound the grid by the highest eye that uses it, not the moving eye.
fn lightSpan() -> vec3f {
  let viewport = frame.viewportCam.xy / frame.scaleTime.x;
  if (frame.transition.x == 1.0) {
    return vec3f(viewport * 1.18, CLOUD_Z_MAX);
  }
  let height = MOSS_GRID_HEIGHT;
  return vec3f(viewport * (1.02 * height / FLIGHT_EYE_DIST), CLOUD_Z_MAX + EXTRA_DEPTH);
}

@compute @workgroup_size(4, 4, 4)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec3f(textureDimensions(sunlightOut));
  let uv = (vec3f(id) + 0.5) / size;
  let t = frame.scaleTime.y;
  microDetail = select(1.0, 0.0, frame.transition.x == 1.0);
  let p = vec3f(frame.viewportCam.zw, -EXTRA_DEPTH * microDetail) + (uv - vec3f(0.5, 0.5, 0.0)) * lightSpan();
  let light = cloudVisibility(p, sunDir3(t), t, sampleWake(p.xy), 0.0, 0.0);
  textureStore(sunlightOut, id, vec4f(light.x / 6.0, light.y, 0.0, 0.0));
}

fn marchClouds(in: VOut, ascii: bool) -> CloudMrtOut {
  let frag = in.pos.xy;
  let cam = frame.viewportCam.zw;
  let alt = clamp(frame.transition.x, 0.0, 1.0);
  if (alt <= 0.0) {
    return CloudMrtOut(vec4f(0.0), vec4f(0.0));
  }
  let pierceMist = clamp(frame.transition.y, 0.0, 1.0);

  // True exponential high-altitude vertical perspective (constant perceived zoom velocity!):
  //   alt = 1.00 (high cruising sky): worldSpan = 1.00 (1.0x vast cloud sea)
  //   alt = 0.70 (approaching cloud tops): worldSpan ~ 0.36 (2.8x closer before touching clouds!)
  //   alt = 0.54 (piercing cloud deck): worldSpan ~ 0.21 (4.8x towering billows)
  //   alt = 0.34 (emerging below cloud base): worldSpan ~ 0.11 (9.4x cloud undersides flying overhead)
  let worldSpan = exp(-MOSS_WORLD_SPAN_RATE * (1.0 - alt));
  let worldBase = cam + (frag - frame.viewportCam.xy * 0.5) / max(frame.scaleTime.x, 1e-4);
  let world = cam + (worldBase - cam) * worldSpan;
  let t = frame.scaleTime.y;
  let sun3 = sunDir3(t);
  let night = frame.theme.x;

  // Close-up aerial lens perspective + strong dynamic wide-angle FOV rush during high-speed climb/dive!
  let flightSpeed = sin(clamp(alt, 0.0, 1.0) * PI);
  let fovStrength = 0.00046 + flightSpeed * 0.00050 + pierceMist * 0.00060;
  let viewOff = (world - cam) * fovStrength;
  let classicDir = normalize(vec3f(viewOff.x, viewOff.y, -1.0));
  // Anchor ray so it passes through world at upper cloud altitude (z = 270).
  let classicOrigin = vec3f(world.x - classicDir.x * (CLOUD_Z_MAX - 270.0), world.y - classicDir.y * (CLOUD_Z_MAX - 270.0), CLOUD_Z_MAX);

  // In flight a real eye travels through the deck. Its height keeps the
  // classic zoom on a plane just under the cloud base, so the trip's pace is
  // unchanged, while nearer crowns grow faster than troughs and rush past the
  // edges. Before rest it hands back to the classic near-orthographic view.
  let persp = frame.theme.w * (1.0 - smoothstep(MOSS_LIGHT_GRID_CEILING, 0.995, alt));
  let eyeZ = frame.cloudFlags.y;
  let eyeDir = normalize(vec3f((worldBase - cam) / FLIGHT_EYE_DIST, -1.0));
  let rayDir = normalize(mix(classicDir, eyeDir, persp));
  let rayOrigin = mix(classicOrigin, vec3f(cam, eyeZ), persp);
  // The classic flight slides the noise to fake the climb; a moving eye must not.
  let ascentZ = frame.transition.z * (1.0 - persp);
  microDetail = persp;

  // --- Vibrant Clear-Day High-Altitude Cobalt & Cerulean Sky ---
  let skyUv = (world - frame.windDt.xy * t * 6.0) / 3400.0;
  let skySweep = fbm2(skyUv * 2.2 + vec2f(1.4, 3.8));
  let radial = clamp(length((world - cam) / 1200.0), 0.0, 1.0);
  let deepAzure = mix(vec3f(0.032, 0.175, 0.62), vec3f(0.0008, 0.0016, 0.007), night);
  let brightCerulean = mix(vec3f(0.095, 0.38, 0.92), vec3f(0.003, 0.007, 0.024), night);
  let paleHaze = mix(vec3f(0.24, 0.56, 1.05), vec3f(0.014, 0.026, 0.065), night);
  var skyCol = mix(brightCerulean, deepAzure, clamp(radial * 0.55 + (1.0 - skySweep) * 0.42, 0.0, 1.0));
  let distantVeil = textureSampleLevel(cloudVol, repeatSamp, vec3f((world - frame.windDt.xy * t * 9.0) / 2600.0, 0.18), 0.0).g;
  skyCol = mix(skyCol, paleHaze, smoothstep(0.56, 0.90, distantVeil) * 0.18);

  let flightEnv = smoothstep(0.08, 0.20, alt) * (1.0 - smoothstep(0.78, 0.95, alt));
  let strataPhase = clamp((alt - 0.16) / 0.66, 0.0, 1.0);
  let strataWave = sin(strataPhase * PI * 3.0);
  let strataSurge = strataWave * strataWave * flightEnv;
  // The classic flight thickens the deck to fake passing strata. The eye
  // needs the gaps: it flies past crowns rather than through a solid wall.
  let edgeRush = (strataSurge * 0.36 + pierceMist * 0.34) * (1.0 - persp);

  let jitter = ign(frag);
  // The classic ray starts on the deck's top; the eye can start above it or inside.
  let invDown = 1.0 / max(-rayDir.z, 0.5);
  let enterDist = max(rayOrigin.z - CLOUD_Z_MAX, 0.0) * invDown;
  let bottom = -EXTRA_DEPTH * persp;
  let slabDist = max(rayOrigin.z - bottom, 0.0) * invDown;
  let coarseStep = clamp((slabDist - enterDist) / 22.0, 3.0, CLOUD_Z_MAX * invDown / 22.0);
  let fineStep = coarseStep * 0.38;

  let wake = sampleWake(world);
  let cosTheta = dot(-rayDir, sun3);

  // Sunlit snow-white crowns paired with crisp cerulean-cobalt 3D cloud shadows (high volumetric relief!).
  let sunLightCol = mix(vec3f(2.68, 2.60, 2.48), vec3f(0.085, 0.125, 0.24), night);
  let skyAmbientTop = mix(vec3f(0.24, 0.48, 0.92), vec3f(0.012, 0.024, 0.065), night);
  let skyAmbientBot = mix(vec3f(0.045, 0.15, 0.44), vec3f(0.002, 0.004, 0.016), night);
  let ipadShadowActive = frame.ipadTilt.w;

  var transmittance = 1.0;
  var scattered = vec3f(0.0);
  var weightedZ = 0.0;
  var weightSum = 0.0;

  // Coarse-to-fine empty-space skipping: fast steps in clear sky, crisp dense steps inside clouds.
  // Looking down from the cloud base sees only its lowest slice. As the
  // camera climbs, both the column below it and the drop concentration grow.
  let column = smoothstep(0.0, MOSS_CLOUD_SEAL, alt);
  var water = 1.0;
  var wispDepth = 0.0;
  if (alt < MOSS_CLOUD_SEAL) {
    // Break the underside into streaks with clear air between them. The
    // camera passes the wisps before it can see the broad cumulus above.
    let baseXY = (worldBase - cam) * (0.25 + 0.35 * alt) + cam - frame.windDt.xy * t * 9.0;
    let wisp = textureSampleLevel(cloudDetail, repeatSamp, vec3f(baseXY / vec2f(850.0, 360.0), 0.23 + alt * 0.6), 0.0).r;
    let filaments = smoothstep(0.32, 0.65, wisp);
    let underside = mix(0.025, 1.0, filaments);
    let core = smoothstep(0.40, MOSS_CLOUD_SEAL, alt);
    water = (mix(0.002, 0.052, column * column) + 0.948 * core * core) * mix(underside, 1.0, core);
    wispDepth = filaments * smoothstep(0.0, 0.28, alt) * (1.0 - column) * 0.70;
  }
  // The eye sees the column below it by itself; the classic view fakes it.
  let rayStart = mix(enterDist + (1.0 - column) * (slabDist - enterDist), enterDist, persp);
  var dist = rayStart + jitter * coarseStep;
  var inCloud = false;
  var zeroRun = 0;
  let maxSteps = select(48, 72, persp > 0.001);

  for (var i = 0; i < maxSteps; i++) {
    if (dist >= slabDist || transmittance < 0.012) {
      break;
    }
    let p = rayOrigin + rayDir * dist;
    // A distant sample covers more world space. Keep the near wisps fine
    // but reach the lower billows before the fixed step budget runs out.
    let stride = 1.0 + 2.5 * persp * smoothstep(125.0, 430.0, dist - enterDist);
    let budgetStep = persp * (slabDist - dist) / f32(maxSteps - i);

    // Coarse and fine lanes share the base density fetches; only fine
    // lanes need the erosion octaves.
    let density = sampleCloudDensity(p, t, wake, inCloud, edgeRush, ascentZ);
    if (!inCloud) {
      if (density > 0.002) {
        inCloud = true;
        zeroRun = 0;
        // Repeatedly backing up at thin edges can exhaust the march
        // before reaching the next bank. Taper that search in flight.
        let backtrack = 1.0 - persp * smoothstep(24.0, 36.0, f32(i));
        dist = max(rayStart, dist - coarseStep * stride * 0.7 * backtrack);
        continue;
      }
      dist += max(coarseStep * stride, budgetStep);
      continue;
    }

    let stepLength = max(fineStep * stride, budgetStep * smoothstep(32.0, 54.0, f32(i)));
    if (density > 0.0025) {
      zeroRun = 0;
      let h = cloudHeight(p.z);

      var visibility: vec2f;
      if (frame.cloudFlags.x > 0.5) {
        let uv = (p - vec3f(cam, bottom)) / lightSpan() + vec3f(0.5, 0.5, 0.0);
        let edge = 0.5 / vec3f(textureDimensions(sunlight));
        visibility = textureSampleLevel(sunlight, repeatSamp, clamp(uv, edge, 1.0 - edge), 0.0).rg * vec2f(6.0, 1.0);
      } else {
        visibility = cloudVisibility(p, sun3, t, wake, edgeRush, ascentZ);
      }
      let shadowOptical = visibility.x * water;
      let msSun = multiScatterSun(shadowOptical * 2.65, cosTheta);
      // Upward sky hemisphere occlusion: high exposed crowns catch bright sky, deep troughs turn cool cobalt.
      let skyOccl = visibility.y;
      let skyVis = exp(-skyOccl * water * 2.6) * (0.34 + 0.66 * exp(-shadowOptical * 0.75));

      let ipadShad = mix(1.0, ipadCloudShadow(p, sun3), ipadShadowActive);
      let direct = sunLightCol * msSun * mix(0.52, 1.0, ipadShad);
      let ambient = mix(skyAmbientBot, skyAmbientTop, pow(h, 0.80)) * skyVis * mix(0.74, 1.0, ipadShad);
      var stepLight = mix(direct + ambient, paleHaze * 0.55, (1.0 - h) * 0.12);

      // Near the eye the drops thin out along wet eddies, so the mist the
      // camera is flying through stays see-through and visibly moves past.
      var nearDensity = density;
      let nearFade = mix(1.0, smoothstep(NEAR_FOG_LO, NEAR_FOG_HI, dist), persp);
      if (nearFade < 0.999) {
        let eddyP = vec3f(p.xy - frame.windDt.xy * (t * 24.0), p.z);
        let eddy = textureSampleLevel(cloudDetail, repeatSamp, eddyP / 36.0, 0.0);
        let curl = textureSampleLevel(cloudDetail, repeatSamp, eddyP / 13.0 + vec3f(0.31, 0.77, 0.0), 0.0);
        let wet = smoothstep(0.12, 0.84, 0.62 * eddy.r + 0.38 * curl.g);
        nearDensity *= mix(0.024 + 0.14 * wet, 1.0, nearFade);
        stepLight *= mix(0.54 + 0.87 * wet, 1.0, nearFade);
      }

      // Denser liquid-water extinction gives crisp, sculptural cumulus edges instead of soft smoke.
      let sigmaT = nearDensity * 0.23 * water;
      let stepTrans = exp(-sigmaT * stepLength);
      let integ = (1.0 - stepTrans) / max(sigmaT, 1e-4);
      let prevTrans = transmittance;
      scattered += prevTrans * stepLight * sigmaT * integ;
      transmittance *= stepTrans;

      let contrib = prevTrans - transmittance;
      if (ascii) {
        weightedZ += p.z * contrib;
        weightSum += contrib;
      }
    } else {
      zeroRun += 1;
      if (zeroRun >= 3) {
        inCloud = false;
      }
    }
    // Finer steps close to the eye, where one step spans most of the screen.
    dist += stepLength * mix(1.0, mix(0.4, 1.0, smoothstep(0.0, NEAR_FOG_HI * 2.0, dist)), persp);
  }

  let wispLight = mix(vec3f(1.25, 1.32, 1.42), vec3f(0.045, 0.075, 0.15), night);
  if (wispDepth > 0.0) {
    let wispTrans = exp(-wispDepth);
    scattered += transmittance * (1.0 - wispTrans) * wispLight;
    transmittance *= wispTrans;
  }
  let skyIpadShad = mix(1.0, ipadCloudShadow(vec3f(world, 80.0), sun3), ipadShadowActive);
  let cloudAlpha = 1.0 - transmittance;
  // Below the cloud deck (over the live shrinking/expanding whole desk), composite pure sunlit
  // cloud radiance with soft white wispy fringes (zero dark outline or blue sky halo).
  let skyBlend = skyBehindCloud(alt);
  let pureCloudLin = mix(
    wispLight,
    scattered / max(cloudAlpha, 0.12),
    smoothstep(0.02, 0.35, cloudAlpha)
  );
  let skyCompositedLin = scattered + transmittance * skyCol * mix(0.84, 1.0, skyIpadShad);
  var finalLin = mix(pureCloudLin, skyCompositedLin, skyBlend);
  // Preserve full 3D cumulus tonal depth while keeping sunlit peaks dazzling snow-white!
  let graded = clamp(agx(finalLin * frame.windDt.w) * 1.03, vec3f(0.0), vec3f(1.0));

  // Restrained sunlit pierce highlight (never washes sculpted clouds into a flat white frame!).
  let mistCol = mix(
    mix(vec3f(0.88, 0.95, 1.0), vec3f(1.0, 1.0, 1.0), 0.55 + 0.45 * cloudAlpha),
    vec3f(0.17, 0.23, 0.36),
    night
  );
  // The eye's own near mist replaces most of the classic white wash.
  var finalRgb = mix(graded, mistCol, pierceMist * (0.12 + 0.14 * cloudAlpha) * (1.0 - 0.6 * persp));
  var combinedCloudAlpha = cloudAlpha;

  // High-speed foreground parallax cloud layer active ONLY during flight (zero cost at rest!):
  // whips past the lens at faster parallax than the deeper volumetric deck so you feel real
  // multi-layer 3D depth as you streak through stacked cloud strata!
  // A flat stand-in for parallax; the eye has the real thing.
  if (flightEnv * (1.0 - persp) > 0.002) {
    let fgSpan = exp(-4.8 * (1.0 - alt));
    let fgWorld = cam + (worldBase - cam) * fgSpan;
    let fgZ = alt * 3.4 + 0.29;
    let fgBase = textureSampleLevel(cloudVol, repeatSamp, vec3f((fgWorld - frame.windDt.xy * t * 30.0) / 1450.0, fgZ), 0.0);
    let fgDet = textureSampleLevel(cloudDetail, repeatSamp, vec3f(fgWorld / 420.0, fgZ * 1.9 + 0.51), 0.0);
    let fgRaw = fgBase.r * 0.72 + fgDet.r * 0.28;
    let radLen = length((in.uv - vec2f(0.5)) * vec2f(1.6, 1.2));
    // Stronger foreground cloud billows whipping past the periphery, plus wispy puffs crossing center.
    let fgBias = 0.06 * smoothstep(0.35, 1.15, radLen) + 0.08 * strataSurge;
    let fgAlpha = smoothstep(0.46 - fgBias, 0.78 - fgBias * 0.5, fgRaw) * flightEnv * (1.0 - persp) * water * 0.78;
    // Directional sunlit crown vs soft cool-cerulean underside on the foreground rushing wisps.
    let fgLight = smoothstep(0.35, 0.85, fgDet.g * 0.65 + (0.5 - (in.uv.x + in.uv.y - 1.0) * 0.35) * 0.35);
    let fgCol = mix(
      mix(vec3f(0.76, 0.86, 0.98), vec3f(0.99, 0.995, 1.0), fgLight),
      mix(vec3f(0.09, 0.14, 0.25), vec3f(0.28, 0.36, 0.51), fgLight),
      night
    );
    finalRgb = mix(finalRgb, fgCol, fgAlpha);
    combinedCloudAlpha = max(combinedCloudAlpha, fgAlpha);
  }

  let outAlpha = mix(combinedCloudAlpha, 1.0, skyBlend);

  var out: CloudMrtOut;
  out.color = vec4f(finalRgb, outAlpha);
  if (ascii) {
    // Compute the local contour tangent for the glyphs only.
    let peakZ = select(240.0, weightedZ / max(weightSum, 1e-4), weightSum > 1e-4);
    let gEps = 28.0;
    // Read the contour where this pixel's ray crosses the peak (the eye's rays fan out).
    let peakHit = rayOrigin.xy + rayDir.xy * ((rayOrigin.z - peakZ) / max(-rayDir.z, 1e-3));
    let g = mix(world, peakHit, persp);
    let dX = sampleCloudDensity(vec3f(g.x + gEps, g.y, peakZ), t, wake, false, edgeRush, ascentZ) -
             sampleCloudDensity(vec3f(g.x - gEps, g.y, peakZ), t, wake, false, edgeRush, ascentZ);
    let dY = sampleCloudDensity(vec3f(g.x, g.y + gEps, peakZ), t, wake, false, edgeRush, ascentZ) -
             sampleCloudDensity(vec3f(g.x, g.y - gEps, peakZ), t, wake, false, edgeRush, ascentZ);
    let gradLen = length(vec2f(dX, dY));
    let tang = select(frame.windDt.xy, vec2f(-dY, dX) / gradLen, gradLen > 1e-4);
    let flowDir = normalize(mix(tang, frame.windDt.xy, 0.22));
    let doubled = vec2f(flowDir.x * flowDir.x - flowDir.y * flowDir.y, 2.0 * flowDir.x * flowDir.y);
    let edgeWeight = clamp(gradLen * 4.8, 0.0, 1.0) * smoothstep(0.06, 0.45, cloudAlpha) * (1.0 - smoothstep(0.72, 0.98, cloudAlpha));
    out.flow = vec4f(doubled, edgeWeight, combinedCloudAlpha);
  }
  return out;
}

@fragment
fn fs_main(in: VOut) -> CloudMrtOut {
  return marchClouds(in, true);
}

@fragment
fn fs_volume(in: VOut) -> @location(0) vec4f {
  return marchClouds(in, false).color;
}
