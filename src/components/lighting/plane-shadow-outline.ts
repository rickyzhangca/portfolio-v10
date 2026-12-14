import {
  evaluateOrigamiMesh,
  getOrigamiModel,
  PLANE_CY,
  PLANE_WIDTH,
} from "@/lib/origami-plane";
import { buildPlaneMatrix } from "@/lib/plane-flight";
import type { DeskCasterState } from "./desk-proxies";
import { OUTLINE_SLICES } from "./desk-proxies-types";
import type { createPlaneMotion } from "./lit-plane-motion";

type Motion = ReturnType<typeof createPlaneMotion>;

/** Scan across the folded triangles, not their convex hull: the notch
 * between the wings must remain open. Coordinates are relative to the card. */
export const planeShadowOutline = (
  motion: Pick<Motion, "activeVariant" | "foldProgress" | "pose">,
  key: string
) => {
  const { activeVariant, foldProgress, pose } = motion;
  const mesh = evaluateOrigamiMesh(
    getOrigamiModel(activeVariant),
    foldProgress
  );
  const m = buildPlaneMatrix(0, pose.pitch, pose.roll);
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  const points = mesh.vertices.map(({ position: [px, py, z] }) => {
    const dx = px - PLANE_WIDTH / 2;
    const dy = py - PLANE_CY;
    const x = pose.glide + m[0] * dx + m[1] * dy + m[2] * z;
    const y = m[3] * dx + m[4] * dy + m[5] * z;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    return { x, y };
  });
  const cx = (left + right) / 2;
  const halfW = (right - left) / 2;
  const step = (bottom - top) / OUTLINE_SLICES;
  const spans = new Float32Array(OUTLINE_SLICES * 2);
  for (let row = 0; row < OUTLINE_SLICES; row += 1) {
    const y = top + step * (row + 0.5);
    let lo = right;
    let hi = left;
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[i % 3 === 2 ? i - 2 : i + 1];
      if (a.y > y !== b.y > y) {
        const x = a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y);
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
    }
    spans[row * 2] = (lo - cx) / halfW;
    spans[row * 2 + 1] = (hi - cx) / halfW;
  }
  return {
    cx,
    cy: (top + bottom) / 2,
    halfH: (bottom - top) / 2,
    halfW,
    key,
    spans,
  };
};

export const planeShadowCaster = (motion: Motion) => {
  let cached: DeskCasterState | undefined;
  return () => {
    const { activeVariant, foldProgress, pose } = motion;
    const key = [
      activeVariant,
      foldProgress.toFixed(4),
      pose.roll.toFixed(3),
      pose.pitch.toFixed(3),
      pose.glide.toFixed(1),
    ].join();
    if (cached?.outline?.key !== key) {
      cached = {
        bottomZ: 0,
        outline: planeShadowOutline(motion, key),
        planeOwned: false,
        radius: 0,
        shape: "plane",
        topZ: 0,
      };
    }
    cached.bottomZ = Math.max(0, pose.lift);
    cached.topZ = cached.bottomZ + 28 * foldProgress;
    cached.shadowOpacity = pose.shadowOpacity;
    return cached;
  };
};
