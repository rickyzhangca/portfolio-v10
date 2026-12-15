import { FRAME } from "./moss-shaders";

// Match the extrusion and homogeneous projection in ipad-pro.wgsl.
const SIDE_SLICES = 17;
const THICKNESS = 24;
const EYE_DISTANCE = 1320;
type IpadPass = Pick<GPURenderPassEncoder, "draw" | "setScissorRect">;

// Inside the rounded body's corner centres the shader discards every side
// fragment. Inscribe a screen rectangle common to all 17 pitched slices:
// shrink by the largest possible perspective divisor and vertical shift.
const drawSides = (pass: IpadPass, f: Float32Array) => {
  const pitch = f[FRAME.ipadTilt];
  const radius = f[FRAME.ipadBody + 3] + 1;
  if (f[FRAME.ipadTilt + 1] || f[FRAME.ipadTransform + 3] || radius <= 8) {
    pass.draw(6, SIDE_SLICES);
    return;
  }
  const width = f[FRAME.viewportCam];
  const height = f[FRAME.viewportCam + 1];
  const scale = f[FRAME.scaleTime];
  const x =
    width / 2 +
    scale *
      (f[FRAME.ipadTransform] +
        f[FRAME.ipadSprite + 2] -
        f[FRAME.viewportCam + 2]);
  const y =
    height / 2 +
    scale *
      (f[FRAME.ipadTransform + 1] +
        f[FRAME.ipadSprite + 3] +
        f[FRAME.transition + 3] -
        f[FRAME.viewportCam + 3]);
  const halfHeight = f[FRAME.ipadBody + 1] - radius;
  const sin = Math.abs(Math.sin(pitch));
  const zoom = f[FRAME.ipadTilt + 2];
  const projected =
    (scale * zoom) /
    (1 + ((halfHeight * sin + THICKNESS) * zoom) / EYE_DISTANCE);
  const rx = (f[FRAME.ipadBody] - radius) * projected;
  const ry = (halfHeight * Math.cos(pitch) - THICKNESS * sin) * projected;
  const left = Math.max(0, Math.ceil(x - rx) + 1);
  const right = Math.min(width, Math.floor(x + rx) - 1);
  const top = Math.max(0, Math.ceil(y - ry) + 1);
  const bottom = Math.min(height, Math.floor(y + ry) - 1);
  if (left >= right || top >= bottom) {
    pass.draw(6, SIDE_SLICES);
    return;
  }
  const strip = (x0: number, y0: number, w: number, h: number) => {
    if (w > 0 && h > 0) {
      pass.setScissorRect(x0, y0, w, h);
      pass.draw(6, SIDE_SLICES);
    }
  };
  strip(0, 0, width, top);
  strip(0, bottom, width, height - bottom);
  strip(0, top, left, bottom - top);
  strip(right, top, width - right, bottom - top);
  pass.setScissorRect(0, 0, width, height);
};

export const drawMossIpad = (pass: IpadPass, f: Float32Array) => {
  const tilted =
    Math.abs(f[FRAME.ipadTilt]) > 0.002 ||
    Math.abs(f[FRAME.ipadTilt + 1]) > 0.002;
  if (tilted && f[FRAME.ipadTilt + 3] > 0.55) {
    drawSides(pass, f);
  }
  pass.draw(6, 1, 0, SIDE_SLICES);
};
