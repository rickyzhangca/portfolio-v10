export const OAK_COORDINATES = /* wgsl */ `
// The shadow plane and the inside of a translucent sleeve see the same cuts.
fn oakCoordinates(p: vec2f, span: vec2f, inset: f32) -> vec3f {
  let uv = p / span;
  let row = floor(uv.y * 4.0);
  let cut = fract((row + 17.0) * 0.618034);
  let stretch = 1.0 + 0.18 * (cut - 0.5);
  let x = uv.x * stretch + cut;
  let y = row * 0.25 + clamp(fract(uv.y * 4.0) * 0.25, inset, 0.25 - inset);
  return vec3f(fract(x), fract(y), stretch);
}

fn oakAlbedo(grain: f32) -> vec3f {
  return vec3f(0.88, 0.805, 0.70) + (grain - 0.5) * vec3f(0.14, 0.16, 0.18);
}

fn oakWorld(local: vec2f, centre: vec2f, basis: vec4f) -> vec2f {
  return centre + mat2x2f(basis.xy, basis.zw) * local;
}

fn oakRoomUV(world: vec2f, frame: vec4f) -> vec2f {
  return clamp(frame.xy + world * frame.z, vec2f(0.002), vec2f(0.998));
}
`;
