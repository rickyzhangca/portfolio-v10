import { Frame } from "./frame-struct.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var cloudColTex: texture_2d<f32>;
@group(0) @binding(2) var cloudFlowTex: texture_2d<f32>;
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

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let cell = floor(in.pos.xy);
  let dpr = max(frame.scaleTime.z, 1.0);
  let viewportCss = max(frame.viewportCam.xy / dpr, vec2f(1.0));
  let cellPx = vec2f(5.0, 7.0);

  // Sample 3x4 sub-taps across each 5x7 CSS cell (cleanly captures volumetric gradients & cloud contours).
  var sumCol = vec3f(0.0);
  var maxCol = vec3f(0.0);
  var dirAcc = vec2f(0.0);
  var edgeAcc = 0.0;
  var alphaAcc = 0.0;

  for (var y = 0; y < 4; y++) {
    for (var x = 0; x < 3; x++) {
      let sub = vec2f((f32(x) + 0.5) * (5.0 / 3.0), (f32(y) + 0.5) * (7.0 / 4.0));
      let uv = clamp((cell * cellPx + sub) / viewportCss, vec2f(0.0005), vec2f(0.9995));
      let c = textureSampleLevel(cloudColTex, linSamp, uv, 0.0);
      let fl = textureSampleLevel(cloudFlowTex, linSamp, uv, 0.0);
      sumCol += c.rgb;
      maxCol = max(maxCol, c.rgb);
      dirAcc += fl.xy * fl.z;
      edgeAcc += fl.z;
      alphaAcc += fl.w;
    }
  }

  // Pure cell mean preserves sunlit cloud-top micro-relief instead of clipping peaks into flat plateaus.
  let meanCol = sumCol / 12.0;
  let avgEdge = edgeAcc / 12.0;
  let avgAlpha = alphaAcc / 12.0;
  let coh = select(0.0, length(dirAcc) / max(edgeAcc, 1e-4), edgeAcc > 1e-3);
  var theta = select(0.0, 0.5 * atan2(dirAcc.y, dirAcc.x), edgeAcc > 1e-3);
  if (theta < 0.0) {
    theta += 3.14159265359;
  }
  let binRaw = floor(theta / (3.14159265359 / 8.0) + 0.5);
  let bin = binRaw - floor(binRaw / 8.0) * 8.0;
  // Pack cloud presence & contour coherence cleanly:
  //   if edgeConf > 0.36 -> curling directional stroke; else density ramp weighted by cloudAlpha!
  let edgeConf = clamp(coh * smoothstep(0.10, 0.44, avgEdge), 0.0, 1.0);
  // Keep the contour direction and the actual cloud coverage in one f16.
  let packed = select(-avgAlpha - 0.01, bin + 0.5 * avgAlpha, edgeConf > 0.35);

  return vec4f(meanCol, packed);
}
