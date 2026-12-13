const CLOUD_BUDGET_MS = 9;
const RECOVERY_MS = 4.7;
const SLOW_SAMPLES = 8;
const FAST_SAMPLES = 16;
const REDUCED_SCALE = 70 / 85;

// The cloud buffer normally has 85 samples per 100 CSS px, before its cap.
// Keep one tier through the whole trip, including a mid-flight reversal.
export const MOSS_FLIGHT_SCALE = 45 / 85;
// Above this the perspective eye blends into the resting camera.
export const MOSS_LIGHT_GRID_CEILING = 0.72;

export const requestsMossAdaptiveQuality = (search: string) =>
  new URLSearchParams(search).get("moss-quality") === "adaptive";

export const createMossCloudQuality = () => {
  let scale = 1;
  let consecutive = 0;
  return {
    get scale() {
      return scale;
    },
    resetSamples() {
      consecutive = 0;
    },
    sample(ms: number) {
      if (!Number.isFinite(ms) || ms <= 0) {
        return;
      }
      const full = scale === 1;
      const shouldChange = full ? ms > CLOUD_BUDGET_MS : ms < RECOVERY_MS;
      consecutive = shouldChange ? consecutive + 1 : 0;
      if (consecutive >= (full ? SLOW_SAMPLES : FAST_SAMPLES)) {
        scale = full ? REDUCED_SCALE : 1;
        consecutive = 0;
      }
    },
  };
};
