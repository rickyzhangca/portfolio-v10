import { lazy } from "react";

// Loaded lazily on hover/click so full-viewport flight stays out of initial JS.
export const loadPlaneFlightOverlay = () =>
  import("./plane-flight-overlay").then((module) => ({
    default: module.PlaneFlightOverlay,
  }));
export const PlaneFlightOverlay = lazy(loadPlaneFlightOverlay);
