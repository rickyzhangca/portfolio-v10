import { perlinFbm3D, worley3D } from "./noise-3d-helpers.wgsl";

@group(0) @binding(0) var outVol: texture_storage_3d<rgba8unorm, write>;

const VOL_SIZE: u32 = CLOUD_VOL_SIZE;

@compute @workgroup_size(4, 4, 4)
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= VOL_SIZE || gid.y >= VOL_SIZE || gid.z >= VOL_SIZE) {
    return;
  }
  let uvw = (vec3f(gid) + vec3f(0.5)) / f32(VOL_SIZE);

  let pBase = perlinFbm3D(uvw, 4.0);
  let w0 = worley3D(uvw, 4.0);
  let w1 = worley3D(uvw, 8.0);
  let w2 = worley3D(uvw, 16.0);
  let wFbm = w0 * 0.625 + w1 * 0.25 + w2 * 0.125;

  let pw = clamp((pBase - (1.0 - wFbm) * 0.42) / (1.0 - (1.0 - wFbm) * 0.42 + 1e-4), 0.0, 1.0);
  let baseShape = clamp(mix(pw, wFbm, 0.30), 0.0, 1.0);

  textureStore(outVol, vec3i(gid), vec4f(baseShape, w0, w1, w2));
}
