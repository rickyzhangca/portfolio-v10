/** Fraction of the trip spent below the cloud volume (in height, not time). */
const CLOUD_BASE_HEIGHT = 0.24;
/** Fraction of flight time spent pulling away from rest (~280ms of 2.9s). */
const DEPART = 0.0966;
/** Fraction of flight time spent settling onto the destination (~510ms of 2.9s). */
const ARRIVE = 0.176;
/**
 * Speed lost in the middle of the trip, which the cloud deck fills: the eye
 * lingers in the vapour (~1.5s inside the deck) while leaving the desk and
 * landing take as long as before, and the cruise is never constant.
 */
const LULL = 0.5;
const STEPS = 1024;

/** Cloud-relative height at which even gaps in the deck hide the desk. */
export const MOSS_CLOUD_SEAL = 0.66;

/** How fast the cloud view zooms with cloud depth (`exp(-rate * (1 - cloud))`). */
export const MOSS_WORLD_SPAN_RATE = 3.4;
/** Thickness of the cloud deck in world px (the shader's `CLOUD_Z_MAX`). */
const CLOUD_DECK_DEPTH = 420;
const getWorldSpan = (cloud: number) =>
  Math.exp(-MOSS_WORLD_SPAN_RATE * (1 - cloud));
/**
 * The flight's eye: its distance to the plane it keeps at the classic zoom,
 * and that plane's height. Chosen so the eye sits on the cloud base at cloud
 * depth 0 and on the deck's top at the seal, so it really passes through.
 */
export const MOSS_FLIGHT_EYE_DISTANCE =
  CLOUD_DECK_DEPTH / (getWorldSpan(MOSS_CLOUD_SEAL) - getWorldSpan(0));
export const MOSS_FLIGHT_EYE_BASE_Z =
  -MOSS_FLIGHT_EYE_DISTANCE * getWorldSpan(0);
/** The iPad's height above the cloud base in world px (the shader's `IPAD_ALT_Z`). */
export const MOSS_IPAD_ALTITUDE = 560;
/**
 * Cloud depth at which the eye rises past the iPad. Before it, the iPad is
 * above and behind the eye, so the flight shows only cloud.
 */
export const MOSS_FLIGHT_IPAD_CLOUD =
  1 +
  Math.log(
    (MOSS_IPAD_ALTITUDE - MOSS_FLIGHT_EYE_BASE_Z) / MOSS_FLIGHT_EYE_DISTANCE
  ) /
    MOSS_WORLD_SPAN_RATE;

/** `?moss-flight=classic` keeps the zoom-only flight for comparison. */
export const requestsMossClassicFlight = (search: string) =>
  new URLSearchParams(search).get("moss-flight") === "classic";

export type MossFlightDirection = "ascent" | "descent";

// Departures kick in at once (quarter sine) so a click answers immediately;
// arrivals ease to rest with no jolt (raised cosine).
const getSpeed = (t: number): number => {
  const depart = t < DEPART ? Math.sin((Math.PI / 2) * (t / DEPART)) : 1;
  const arrive =
    t > 1 - ARRIVE ? (1 - Math.cos((Math.PI * (1 - t)) / ARRIVE)) / 2 : 1;
  return depart * arrive * (1 - LULL * Math.sin(Math.PI * t) ** 2);
};

const TRAVEL = (() => {
  const table = new Float64Array(STEPS + 1);
  for (let i = 1; i <= STEPS; i += 1) {
    const mid = getSpeed((i - 0.5) / STEPS);
    table[i] = table[i - 1] + mid;
  }
  const total = table[STEPS];
  return table.map((value) => value / total);
})();

/** Share of the trip covered after `progress` of its duration. */
const getTravel = (progress: number): number => {
  const scaled = Math.min(1, Math.max(0, progress)) * STEPS;
  const index = Math.min(STEPS - 1, Math.floor(scaled));
  return TRAVEL[index] + (TRAVEL[index + 1] - TRAVEL[index]) * (scaled - index);
};

const getProgress = (travel: number): number => {
  const target = Math.min(1, Math.max(0, travel));
  let low = 0;
  let high = STEPS;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (TRAVEL[mid] < target) {
      low = mid;
    } else {
      high = mid;
    }
  }
  const span = TRAVEL[high] - TRAVEL[low];
  return (low + (span > 0 ? (target - TRAVEL[low]) / span : 0)) / STEPS;
};

/** Camera height (0 desk, 1 sky) and cloud depth after `progress` of a trip. */
export const getMossFlightPose = (
  progress: number,
  direction: MossFlightDirection
) => {
  const travel = getTravel(progress);
  const height = direction === "ascent" ? travel : 1 - travel;
  const cloud = Math.max(
    0,
    (height - CLOUD_BASE_HEIGHT) / (1 - CLOUD_BASE_HEIGHT)
  );
  return { cloud, height };
};

/** Trip progress at which a flight in `direction` passes `height`. */
export const getMossFlightProgress = (
  height: number,
  direction: MossFlightDirection
): number => getProgress(direction === "ascent" ? height : 1 - height);
