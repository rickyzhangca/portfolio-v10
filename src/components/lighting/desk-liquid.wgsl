// One cell carries corrected arrival, front velocity, height and vertical velocity.
// Integrate in 60 Hz units. The clock drives the bulk flow, not the spring.
@group(0) @binding(0) var<uniform> stepInfo: vec4f;
@group(0) @binding(1) var path: texture_2d<f32>;
@group(0) @binding(2) var previous: texture_2d<f32>;
@group(0) @binding(3) var surface: texture_storage_2d<rgba16float, write>;

fn pathTime(p: vec4f) -> f32 {
  return dot(p.rg, vec2f(256.0, 1.0)) / 257.0;
}

fn neighbour(p: vec2i, centre: vec2f) -> vec2f {
  let q = clamp(p, vec2i(0), vec2i(stepInfo.xy) - 1);
  let route = textureLoad(path, q, 0);
  // No flux through the object. The reflected wave piles up at its edge.
  return mix(centre, textureLoad(previous, q, 0).xz, route.a);
}

@compute @workgroup_size(8, 8)
fn advance(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  if (any(p >= vec2i(stepInfo.xy))) { return; }
  let route = textureLoad(path, p, 0);
  let t = pathTime(route);
  let dt = stepInfo.w;
  if (dt <= 0.0 || route.a < 0.5) {
    textureStore(surface, p, vec4f(t, 0.0, 0.0, 0.0));
    return;
  }
  let old = textureLoad(previous, p, 0);
  let left = neighbour(p - vec2i(1,0), old.xz);
  let right = neighbour(p + vec2i(1,0), old.xz);
  let up = neighbour(p - vec2i(0,1), old.xz);
  let down = neighbour(p + vec2i(0,1), old.xz);
  let span = max(stepInfo.x, stepInfo.y);
  let lap = left + right + up + down - 4.0 * old.xz;
  let wall = 1.0 - smoothstep(0.0, 4.0, (route.b * 255.0 - 128.0) / 21.0);
  let age = (stepInfo.z - t) * span;
  let near = 1.0 - smoothstep(3.0, 16.0, abs(age));
  // Curvature of the isochrone, excluding its normal second derivative.
  let gradient = vec2f(right.x - left.x, down.x - up.x) * span * 0.5;
  let tang = vec2f(-gradient.y, gradient.x) * inverseSqrt(dot(gradient,gradient) + 0.01);
  let second = (vec2f(left.x + right.x, up.x + down.x) - 2.0 * old.x) * span;
  let curve = dot(tang * tang, second);
  let bend = (old.x - t) * span;
  let tension = mix(lap.x * span, curve, 0.48);
  let acceleration = 0.15 * tension - 0.085 * bend + 0.17 * wall * near;
  let velocity = (old.y + dt * acceleration) * exp(-0.32 * dt);
  let front = t + clamp(bend + dt * velocity, -3.0, 3.0) / span;

  // Opposing fronts form a ridge in arrival time. Their neck fills early
  // and excites a damped capillary wave instead of leaving a bright seam.
  let join = smoothstep(0.28, 1.4, -lap.x * span) * (1.0 - wall);
  let impulse = exp(-0.12 * age * age) * (0.16 + 0.42 * wall + 0.95 * join);
  let force = 0.17 * lap.y - 0.094 * old.z + impulse;
  let vz = (old.w + dt * force) * exp(-0.24 * dt);
  textureStore(surface, p, vec4f(front, velocity, clamp(old.z + dt * vz, -2.5, 5.0), vz));
}
