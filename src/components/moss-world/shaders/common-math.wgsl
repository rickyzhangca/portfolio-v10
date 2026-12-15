const PI = 3.14159265359;
const TAU = 6.28318530718;

fn hash1(p: vec2f) -> f32 {
  var q = fract(p * vec2f(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash1(i), hash1(i + vec2f(1.0, 0.0)), u.x),
    mix(hash1(i + vec2f(0.0, 1.0)), hash1(i + vec2f(1.0, 1.0)), u.x),
    u.y
  );
}

fn fbm2(p: vec2f) -> f32 {
  let rot = mat2x2f(vec2f(0.8, 0.6), vec2f(-0.6, 0.8));
  return 0.65 * vnoise(p) + 0.35 * vnoise(rot * p * 2.03 + vec2f(17.3, 9.2));
}

fn luminance(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

fn remap(v: f32, lo: f32, hi: f32, newLo: f32, newHi: f32) -> f32 {
  return newLo + clamp((v - lo) / max(hi - lo, 1e-5), 0.0, 1.0) * (newHi - newLo);
}

fn sdRoundBox(p: vec2f, b: vec2f, r: f32) -> f32 {
  let cr = min(r, min(b.x, b.y));
  let q = abs(p) - b + vec2f(cr);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - cr;
}

fn sdRoundBoxNormal(p: vec2f, b: vec2f, r: f32, eps: f32) -> vec2f {
  let e = vec2f(eps, 0.0);
  let gx = sdRoundBox(p + e.xy, b, r) - sdRoundBox(p - e.xy, b, r);
  let gy = sdRoundBox(p + e.yx, b, r) - sdRoundBox(p - e.yx, b, r);
  let g = vec2f(gx, gy);
  let len = length(g);
  return select(vec2f(0.0, -1.0), g / len, len > 1e-5);
}

fn toIpadLocal(world: vec2f) -> vec2f {
  let rel = world - frame.ipadTransform.xy;
  let c = frame.ipadTransform.z;
  let s = frame.ipadTransform.w;
  return vec2f(rel.x * c + rel.y * s, -rel.x * s + rel.y * c);
}

fn worldToNdc(world: vec2f) -> vec2f {
  let cam = frame.viewportCam.zw;
  let halfVp = frame.viewportCam.xy * 0.5;
  let screen = (world - cam) * frame.scaleTime.x;
  return vec2f(screen.x / halfVp.x, -screen.y / halfVp.y);
}

// High-altitude clear-day raking sun (upper-left ~29 deg elevation to carve crisp 3D cumulus relief).
fn sunDir3(t: f32) -> vec3f {
  let baseDir = frame.worldSun.zw;
  let baseAz = atan2(baseDir.y, baseDir.x);
  let az = baseAz + 0.06 * sin(t * 0.09);
  let el = 0.50 + 0.03 * sin(t * 0.07 + 1.2);
  return normalize(vec3f(cos(az) * cos(el), sin(az) * cos(el), sin(el)));
}

// Filmic AgX tonemapping tuned for bright snow-white cumulus crowns & deep alpine azure sky.
fn agxContrast(x: vec3f) -> vec3f {
  let x2 = x * x;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

fn agx(c: vec3f) -> vec3f {
  let inset = mat3x3f(
    vec3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051),
    vec3f(0.0784335999999992, 0.878468636469772, 0.0784336),
    vec3f(0.0792237451477643, 0.0791661274605434, 0.879142973793104)
  );
  var v = inset * max(c, vec3f(0.0));
  v = clamp(log2(max(v, vec3f(1e-10))), vec3f(-12.47393), vec3f(4.026069));
  v = (v + 12.47393) / 16.500999;
  v = agxContrast(v);
  v = pow(max(v, vec3f(0.0)), vec3f(1.06));
  let l = luminance(v);
  v = l + 1.12 * (v - l);
  let outset = mat3x3f(
    vec3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438),
    vec3f(-0.0980208811401368, 1.15190312990417, -0.0980434501171241),
    vec3f(-0.0990297440797205, -0.0989611768448433, 1.15107367264116)
  );
  return clamp(outset * v, vec3f(0.0), vec3f(1.0));
}

// Below the deck, gaps reveal the live desk. Above it, those gaps show sky.
fn skyBehindCloud(alt: f32) -> f32 {
  return smoothstep(0.32, MOSS_CLOUD_SEAL, alt);
}
