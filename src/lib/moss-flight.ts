/** Fraction of the trip below the cloud volume (in height, not time). */
export const CLOUD_BASE_HEIGHT = 0.24;
/** Fraction of the original clock spent pulling away from rest. */
const DEPART = 0.0966;
/** Fraction of the original clock spent settling onto the destination. */
const ARRIVE = 0.176;
/** Speed lost in the middle of the original trip. */
const LULL = 0.5;
const STEPS = 1024;

/** Cloud-relative height at which even gaps in the deck hide the desk. */
export const MOSS_CLOUD_SEAL = 0.66;

/** How fast the cloud view zooms with cloud depth (`exp(-rate * (1 - cloud))`). */
export const MOSS_WORLD_SPAN_RATE = 3.4;
/** The original crown stays at the same world height above the desk. */
export const MOSS_CLOUD_TOP_Z = 420;
const getWorldSpan = (cloud: number) =>
  Math.exp(-MOSS_WORLD_SPAN_RATE * (1 - cloud));
/**
 * The flight's eye: its distance to the plane it keeps at the classic zoom,
 * and that plane's height. Chosen so the eye sits on the cloud base at cloud
 * depth 0 and on the deck's top at the seal, so it really passes through.
 */
export const MOSS_FLIGHT_EYE_DISTANCE =
  MOSS_CLOUD_TOP_Z / (getWorldSpan(MOSS_CLOUD_SEAL) - getWorldSpan(0));
const MOSS_FLIGHT_EYE_BASE_Z = -MOSS_FLIGHT_EYE_DISTANCE * getWorldSpan(0);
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

const sample = (table: Float64Array, progress: number): number => {
  const scaled = Math.min(1, Math.max(0, progress)) * STEPS;
  const index = Math.min(STEPS - 1, Math.floor(scaled));
  return table[index] + (table[index + 1] - table[index]) * (scaled - index);
};

const getProgress = (table: Float64Array, travel: number): number => {
  const target = Math.min(1, Math.max(0, travel));
  let low = 0;
  let high = STEPS;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (table[mid] < target) {
      low = mid;
    } else {
      high = mid;
    }
  }
  const span = table[high] - table[low];
  return (low + (span > 0 ? (target - table[low]) / span : 0)) / STEPS;
};

const cloudTop = CLOUD_BASE_HEIGHT + (1 - CLOUD_BASE_HEIGHT) * MOSS_CLOUD_SEAL;

// Extend downwards so the cloud tops, iPad and resting view stay in place.
// At the original crossing speed (~550 world px/s), 0.77s adds ~420px.
export const MOSS_EXTRA_DEPTH = 420;
const BILLOWS_START = 0.52;
const extraTravel = (cloud: number) => {
  const u = Math.min(
    1,
    Math.max(0, (cloud - BILLOWS_START) / (MOSS_CLOUD_SEAL - BILLOWS_START))
  );
  return u ** 3 * (10 + u * (6 * u - 15));
};

export const getMossEyeZ = (cloud: number) =>
  MOSS_FLIGHT_EYE_BASE_Z +
  MOSS_FLIGHT_EYE_DISTANCE * getWorldSpan(cloud) -
  MOSS_EXTRA_DEPTH * (1 - extraTravel(cloud));

const stretchCloud = (duration: number, direction: MossFlightDirection) => {
  const ascending = direction === "ascent";
  const base = getProgress(
    TRAVEL,
    ascending ? CLOUD_BASE_HEIGHT : 1 - CLOUD_BASE_HEIGHT
  );
  const top = getProgress(TRAVEL, ascending ? cloudTop : 1 - cloudTop);
  const extra = Math.abs(top - base) * 0.5;
  // Advance time and physical distance together through the extra volume.
  const clock = TRAVEL.map((distance, i) => {
    const height = ascending ? distance : 1 - distance;
    const cloud = (height - CLOUD_BASE_HEIGHT) / (1 - CLOUD_BASE_HEIGHT);
    const added = extraTravel(cloud);
    return (i / STEPS + extra * (ascending ? added : 1 - added)) / (1 + extra);
  });
  const travel = clock.map((_, i) =>
    sample(TRAVEL, getProgress(clock, i / STEPS))
  );
  return { duration: duration * (1 + extra), travel };
};

const flights = {
  ascent: stretchCloud(2900, "ascent"),
  descent: stretchCloud(3000, "descent"),
};

export const getMossFlightDuration = (direction: MossFlightDirection) =>
  flights[direction].duration;

/** Camera height (0 desk, 1 sky) and cloud depth after `progress` of a trip. */
export const getMossFlightPose = (
  progress: number,
  direction: MossFlightDirection
) => {
  const travel = sample(flights[direction].travel, progress);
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
): number =>
  getProgress(
    flights[direction].travel,
    direction === "ascent" ? height : 1 - height
  );
