export const isDeskLampSupported = () =>
  typeof navigator !== "undefined" &&
  typeof navigator.gpu?.requestAdapter === "function";
