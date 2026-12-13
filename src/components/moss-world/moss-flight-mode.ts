import {
  MOSS_FLIGHT_IPAD_CLOUD,
  requestsMossClassicFlight,
} from "@/lib/moss-flight";

/** 1: the flight's eye travels through the deck; 0: the classic zoom. */
export const MOSS_FLIGHT_EYE =
  typeof window !== "undefined" &&
  requestsMossClassicFlight(window.location.search)
    ? 0
    : 1;

/**
 * Cloud depths over which the iPad flies in. The eye shows it only once it
 * has risen past it; the classic zoom brings it in from deeper in the deck.
 */
const IPAD_SPAN = MOSS_FLIGHT_EYE ? 1 - MOSS_FLIGHT_IPAD_CLOUD : 0.42;

/** The iPad's flight from 0 (at rest) to 1 (gone) at `cloud` depth. */
export const getMossIpadFlight = (cloud: number) =>
  Math.min(1, Math.max(0, (1 - cloud) / IPAD_SPAN));
