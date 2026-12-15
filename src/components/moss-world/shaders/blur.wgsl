@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VOut;
  o.pos = vec4f(xy * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(xy.x, 1.0 - xy.y);
  return o;
}

// 17-tap Gaussian (sigma ~ 4.2 at 1/4 res) in 9 bilinear hardware taps.
fn blur(in: VOut, axis: vec2f) -> vec4f {
  let dims = vec2f(textureDimensions(src, 0));
  let stepUv = axis / max(dims, vec2f(1.0));
  var acc = textureSampleLevel(src, samp, in.uv, 0.0) * 0.09920;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 1.47876, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 1.47876, 0.0)
  ) * 0.18499;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 3.45056, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 3.45056, 0.0)
  ) * 0.13989;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 5.42270, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 5.42270, 0.0)
  ) * 0.08459;
  acc += (
    textureSampleLevel(src, samp, in.uv + stepUv * 7.39538, 0.0) +
    textureSampleLevel(src, samp, in.uv - stepUv * 7.39538, 0.0)
  ) * 0.04092;
  return acc;
}

@fragment
fn horizontal(in: VOut) -> @location(0) vec4f {
  return blur(in, vec2f(1.0, 0.0));
}

@fragment
fn vertical(in: VOut) -> @location(0) vec4f {
  return blur(in, vec2f(0.0, 1.0));
}
