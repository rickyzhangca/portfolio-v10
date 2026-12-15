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

@fragment
fn fs_main(in: VOut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(src, 0));
  let h = 0.5 / max(dims, vec2f(1.0));
  let c0 = textureSampleLevel(src, samp, in.uv + vec2f(-h.x, -h.y), 0.0);
  let c1 = textureSampleLevel(src, samp, in.uv + vec2f(h.x, -h.y), 0.0);
  let c2 = textureSampleLevel(src, samp, in.uv + vec2f(-h.x, h.y), 0.0);
  let c3 = textureSampleLevel(src, samp, in.uv + vec2f(h.x, h.y), 0.0);
  return (c0 + c1 + c2 + c3) * 0.25;
}
