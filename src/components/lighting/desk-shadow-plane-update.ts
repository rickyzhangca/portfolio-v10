import {
  areLampShadowsHeld,
  getEffectiveLampHeight,
  getLampConfig,
  getLampEntranceStart,
  getNocturneMix,
  getStudioRig,
  isLampSceneHidden,
  wakeLamp,
} from "./desk-lamp";
import { WAVE } from "./desk-liquid";
import { getDeskProxies } from "./desk-proxies";
import {
  writeShadowCaster,
  writeShadowHeader,
} from "./desk-shadow-plane-casters";
import {
  CASTER_FLOATS,
  type EntranceMeta,
  easeOutCubic,
  FADE_IN_MS,
  HEADER_FLOATS,
  MAX_PLANE_DIM,
  PLANE_SCALE,
  readEntranceState,
} from "./desk-shadow-plane-entrance";
import { drawQuad, type Gpu } from "./gpu";
import { enqueueGpuDraw } from "./lit-surface";

export interface ShadowPlaneUpdateInput {
  abort: AbortController;
  buffer: GPUBuffer;
  canvas: HTMLCanvasElement;
  context: GPUCanvasContext;
  data: Float32Array;
  getCameraOrigin: () => { left: number; top: number };
  getCameraScale: () => number;
  getSurface: (pass: number) => {
    prepare: (data: Float32Array) => {
      bindGroup: GPUBindGroup;
      pipeline: GPURenderPipeline;
    };
    oak: boolean;
  };
  gpu: Gpu;
  metaCache: WeakMap<Element, EntranceMeta>;
  mountAt: number;
  owner: object;
  reducedMotion: boolean;
}

export const createShadowPlaneUpdate = ({
  abort,
  getSurface,
  buffer,
  canvas,
  context,
  data,
  getCameraOrigin,
  getCameraScale,
  gpu,
  metaCache,
  mountAt,
  owner,
  reducedMotion,
}: ShadowPlaneUpdateInput) => {
  let lastSignature = "";

  return (lamp: { x: number; y: number }) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!(vw > 0 && vh > 0)) {
      return;
    }

    const now = performance.now();
    const hidden = isLampSceneHidden();
    const held = areLampShadowsHeld();
    const entranceStartedAt = getLampEntranceStart();

    const intensity = hidden
      ? 0
      : easeOutCubic(Math.min(1, (now - mountAt) / FADE_IN_MS));
    if (!hidden && now - mountAt < FADE_IN_MS) {
      wakeLamp();
    }
    if (held) {
      wakeLamp();
    }

    const proxies = getDeskProxies();
    const lampConfig = getLampConfig();
    const heightPx = getEffectiveLampHeight();
    const nocturneMix = getNocturneMix();
    const studioRig = getStudioRig();
    const { nocturneAngleDeg, nocturneGlow } = lampConfig;
    const cameraScale = getCameraScale();
    const cameraOrigin = getCameraOrigin();
    const { prepare, oak } = getSurface(studioRig.renderPass);
    const density = oak
      ? Math.min(window.devicePixelRatio, 2, Math.sqrt(6_000_000 / (vw * vh)))
      : PLANE_SCALE;
    const limit = oak ? 4096 : MAX_PLANE_DIM;
    const pixelWidth = Math.max(1, Math.min(limit, Math.round(vw * density)));
    const pixelHeight = Math.max(1, Math.min(limit, Math.round(vh * density)));

    let count = 0;
    const originSig =
      oak || nocturneMix > 0.001
        ? `${Math.round(cameraOrigin.left * 2)},${Math.round(cameraOrigin.top * 2)}|${Math.round(studioRig.horizon.z * 2)}`
        : "";
    let sig = `${pixelWidth}x${pixelHeight}|${Math.round(lamp.x * 2)},${Math.round(lamp.y * 2)},${Math.round(heightPx * 2)}|${Math.round(intensity * 100)}|${Math.round(nocturneMix * 1000)},${Math.round(nocturneGlow * 100)},${Math.round(nocturneAngleDeg * 10)}|${originSig}|${studioRig.renderPass}|${studioRig.stripTint.x.toFixed(3)},${studioRig.stripTint.y.toFixed(3)},${studioRig.stripTint.z.toFixed(3)}|`;

    if (oak) {
      sig += `oak:${cameraScale}:${data[WAVE.progress]}:${data[WAVE.direction]}|`;
    }
    let anyEntranceActive = false;
    if (!hidden) {
      for (const proxy of proxies) {
        if (!proxy.planeOwned || proxy.opacity <= 0.005) {
          continue;
        }
        const { active, fadeAlpha, meta, riseLift, riseRemaining } =
          readEntranceState({
            cameraScale,
            entranceStartedAt,
            held,
            metaCache,
            now,
            proxy,
            reducedMotion,
          });
        if (active) {
          anyEntranceActive = true;
        }
        const casterSig = writeShadowCaster(
          data,
          count,
          cameraOrigin,
          cameraScale,
          proxy,
          fadeAlpha,
          riseLift,
          riseRemaining,
          meta
        );
        if (casterSig !== null) {
          count += 1;
          sig += casterSig;
        }
      }
    }
    if (anyEntranceActive) {
      wakeLamp();
    }

    if (sig === lastSignature) {
      return;
    }
    lastSignature = sig;

    writeShadowHeader(data, {
      cameraOrigin,
      cameraScale,
      count,
      heightPx,
      intensity,
      lamp,
      nocturneGlow,
      nocturneMix,
      oak,
      studioRig,
      vh,
      vw,
    });

    return () => {
      if (abort.signal.aborted) {
        return;
      }
      enqueueGpuDraw(owner, () => {
        if (abort.signal.aborted) {
          return;
        }
        gpu.device.queue.writeBuffer(
          buffer,
          0,
          data.buffer,
          0,
          (HEADER_FLOATS + count * CASTER_FLOATS) * 4
        );
        const { pipeline, bindGroup } = prepare(data);
        drawQuad(gpu, canvas, context, pipeline, bindGroup, {
          height: pixelHeight,
          width: pixelWidth,
        });
      });
    };
  };
};
