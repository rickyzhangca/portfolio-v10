import { Frame } from "./frame-struct.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> wakeIn: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> wakeOut: array<vec4f>;

const GRID_W: u32 = WAKE_GRID_W;
const GRID_H: u32 = WAKE_GRID_H;

fn readCell(x: i32, y: i32) -> vec4f {
  let cx = u32(clamp(x, 0, i32(GRID_W) - 1));
  let cy = u32(clamp(y, 0, i32(GRID_H) - 1));
  return wakeIn[cy * GRID_W + cx];
}

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= GRID_W || gid.y >= GRID_H) {
    return;
  }

  let idx = gid.y * GRID_W + gid.x;
  if (frame.scaleTime.w > 0.5) {
    wakeOut[idx] = vec4f(0.0);
    return;
  }

  let ix = i32(gid.x);
  let iy = i32(gid.y);
  let cell = wakeIn[idx];
  var disp = cell.xy;
  var vel = cell.zw;

  let avgDisp = 0.25 * (
    readCell(ix - 1, iy).xy +
    readCell(ix + 1, iy).xy +
    readCell(ix, iy - 1).xy +
    readCell(ix, iy + 1).xy
  );
  let laplacian = avgDisp - disp;

  let dt = clamp(frame.windDt.z, 0.002, 0.033);
  let worldPos = ((vec2f(f32(gid.x), f32(gid.y)) + vec2f(0.5)) / vec2f(f32(GRID_W), f32(GRID_H))) * frame.worldSun.xy;

  // Soft fluid-like air recovery so parted cloud vapor swirls and gently reforms.
  let stiffness = 4.2;
  let damping = 2.6;
  let coupling = 48.0;
  var acc = -stiffness * disp - damping * vel + coupling * laplacian;

  if (frame.cloudFlags.z > 0.5) {
    let toCell = worldPos - frame.pointerWorld.xy;
    let dist = length(toCell);
    let radius = 135.0;
    if (dist < radius * 2.5) {
      let falloff = exp(-(dist * dist) / (radius * radius * 0.72));
      let ptrVel = frame.pointerWorld.zw;
      let speed = length(ptrVel);
      let radialDir = select(vec2f(0.0), toCell / dist, dist > 1.5);
      // Gentle tangential swirl + directional drag like dragging a hand through clouds!
      let swirlDir = vec2f(-radialDir.y, radialDir.x);
      let radialPart = radialDir * (120.0 + min(speed * 0.55, 360.0));
      acc += (ptrVel * 1.15 + radialPart * 0.45 + swirlDir * min(speed * 0.35, 200.0)) * falloff * 2.6;
    }
  }

  // Soft expanding updraft ring when user taps the sky/clouds.
  let rippleStrength = frame.ripple.w;
  if (rippleStrength > 0.001) {
    let age = frame.ripple.z;
    let ringRadius = 28.0 + age * 280.0;
    let toCell = worldPos - frame.ripple.xy;
    let dist = length(toCell);
    let band = 82.0 + age * 54.0;
    let delta = dist - ringRadius;
    let env = exp(-(delta * delta) / (band * band)) * exp(-age * 1.2) * rippleStrength;
    let dir = select(vec2f(1.0, 0.0), toCell / dist, dist > 1.0);
    acc += dir * env * 1200.0;
  }

  vel += acc * dt;
  disp += vel * dt;

  let mag = length(disp);
  if (mag > 95.0) {
    disp = disp * (95.0 / mag);
    vel *= 0.78;
  }
  if (mag < 0.004 && length(vel) < 0.004) {
    disp = vec2f(0.0);
    vel = vec2f(0.0);
  }

  wakeOut[idx] = vec4f(disp, vel);
}
