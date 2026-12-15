import type { MossRenderFrameState } from "./moss-renderer-types";

export const AMBIENT_FRAME_MS = 1000 / 30;

// Reuse the cloud and its reduced glyphs while only the screen or the glass
// moves. Advance the fluid by the time since its last step, not the HUD's.
export const createCloudCadence = (reduced = false) => {
  let last = -1;
  let due = 0;
  let previous: MossRenderFrameState | undefined;
  return (state: MossRenderFrameState, invalidated: boolean) => {
    const now = state.timeSeconds * 1000;
    const camera = previous?.camera;
    const live =
      invalidated ||
      state.flying ||
      previous?.flying ||
      (!reduced && (state.pointerActive || state.ripple)) ||
      state.night !== previous?.night ||
      state.camera.zoom !== camera?.zoom ||
      state.camera.centerX !== camera.centerX ||
      state.camera.centerY !== camera.centerY;
    // Reduced motion freezes shader time and disables the wake. Media can
    // keep presenting without expiring the last cloud and glyph textures.
    if (!live && (reduced || now + 0.5 < due)) {
      return null;
    }
    const dt = last < 0 ? state.dtSeconds : (now - last) / 1000;
    previous = state;
    last = now;
    due =
      (live || now - due >= AMBIENT_FRAME_MS ? now : due) + AMBIENT_FRAME_MS;
    return dt ?? 1 / 60;
  };
};
