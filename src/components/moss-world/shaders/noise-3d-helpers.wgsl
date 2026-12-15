fn hash33(pIn: vec3f) -> vec3f {
  var p = fract(pIn * vec3f(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

fn tileMod(v: vec3f, period: f32) -> vec3f {
  return v - floor(v / period) * period;
}

// Seamless periodic 3D gradient Perlin noise.
export fn perlin3D(uvw: vec3f, freq: f32) -> f32 {
  let p = uvw * freq;
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

  var acc = 0.0;
  for (var dz = 0; dz <= 1; dz++) {
    for (var dy = 0; dy <= 1; dy++) {
      for (var dx = 0; dx <= 1; dx++) {
        let o = vec3f(f32(dx), f32(dy), f32(dz));
        let cell = tileMod(i + o, freq);
        let grad = normalize(hash33(cell + vec3f(freq * 3.17)) * 2.0 - 1.0);
        let d = dot(grad, f - o);
        let wx = select(1.0 - u.x, u.x, dx == 1);
        let wy = select(1.0 - u.y, u.y, dy == 1);
        let wz = select(1.0 - u.z, u.z, dz == 1);
        acc += d * wx * wy * wz;
      }
    }
  }
  return acc * 0.5 + 0.5;
}

export fn perlinFbm3D(uvw: vec3f, baseFreq: f32) -> f32 {
  var sum = 0.0;
  var amp = 0.55;
  var freq = baseFreq;
  var norm = 0.0;
  for (var i = 0; i < 4; i++) {
    sum += amp * perlin3D(uvw, freq);
    norm += amp;
    freq *= 2.0;
    amp *= 0.5;
  }
  return sum / norm;
}

// Seamless periodic 3D Inverted-Worley noise (puffy cauliflower cumulus domes).
export fn worley3D(uvw: vec3f, freq: f32) -> f32 {
  let p = uvw * freq;
  let i = floor(p);
  let f = p - i;
  var minDist = 10.0;
  for (var dz = -1; dz <= 1; dz++) {
    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) {
        let o = vec3f(f32(dx), f32(dy), f32(dz));
        let cell = tileMod(i + o, freq);
        let pt = o + hash33(cell + vec3f(freq * 7.13));
        let dist = length(pt - f);
        minDist = min(minDist, dist);
      }
    }
  }
  return clamp(1.0 - minDist, 0.0, 1.0);
}
