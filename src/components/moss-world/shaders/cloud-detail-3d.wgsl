import { perlin3D, worley3D } from "./noise-3d-helpers.wgsl";

@group(0) @binding(0) var outVol: texture_storage_3d<rgba8unorm, write>;

const DETAIL_SIZE: u32 = CLOUD_DETAIL_SIZE;

fn curlPotential(uvw: vec3f) -> f32 {
  return perlin3D(uvw, 2.0) * 0.65 + perlin3D(uvw, 4.0) * 0.35;
}

@compute @workgroup_size(4, 4, 4)
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= DETAIL_SIZE || gid.y >= DETAIL_SIZE || gid.z >= DETAIL_SIZE) {
    return;
  }
  let uvw = (vec3f(gid) + vec3f(0.5)) / f32(DETAIL_SIZE);

  let d0 = worley3D(uvw, 2.0);
  let d1 = worley3D(uvw, 4.0);
  let d2 = worley3D(uvw, 8.0);
  let detailFbm = d0 * 0.625 + d1 * 0.25 + d2 * 0.125;
  let fineFbm = d1 * 0.65 + d2 * 0.35;

  let eps = 1.0 / f32(DETAIL_SIZE);
  let dPsiDy = (curlPotential(fract(uvw + vec3f(0.0, eps, 0.0))) - curlPotential(fract(uvw - vec3f(0.0, eps, 0.0)))) / (2.0 * eps);
  let dPsiDx = (curlPotential(fract(uvw + vec3f(eps, 0.0, 0.0))) - curlPotential(fract(uvw - vec3f(eps, 0.0, 0.0)))) / (2.0 * eps);
  let curlX = clamp(dPsiDy * 0.25, -1.0, 1.0) * 0.5 + 0.5;
  let curlY = clamp(-dPsiDx * 0.25, -1.0, 1.0) * 0.5 + 0.5;

  textureStore(outVol, vec3i(gid), vec4f(detailFbm, fineFbm, curlX, curlY));
}
