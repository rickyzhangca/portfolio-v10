import { packReceiverProxies } from "./desk-proxies";
import { packStudioRig } from "./lighting-rig";
import type { PaperFrame } from "./paper-renderer-types";
import { CASTERS_OFFSET, RIG_OFFSET } from "./paper-shader.wgsl?receiver";

export { UNIFORM_FLOATS as PAPER_FLOATS } from "./paper-shader.wgsl?receiver";

export const packPaperFrame = (
  frame: PaperFrame,
  stage: number,
  data: Float32Array
) => {
  data.set([
    frame.width,
    frame.height,
    frame.radius,
    frame.intensity,
    frame.light.x,
    frame.light.y,
    frame.light.z,
    frame.margin,
    frame.seed.x,
    frame.seed.y,
    frame.curl,
    frame.kind === "sheet" ? 0 : 1,
    frame.curlCorner.x,
    frame.curlCorner.y,
    frame.curlRadius,
    frame.relief,
    frame.texture.pulp,
    frame.texture.fibres,
    frame.texture.wrinkles,
    frame.receiverZ,
    frame.gloss,
    stage,
    Number(frame.rig.oakDesk),
    0,
  ]);
  packStudioRig(frame.rig, data, RIG_OFFSET);
  packReceiverProxies(frame.shadows, data, CASTERS_OFFSET);
};
