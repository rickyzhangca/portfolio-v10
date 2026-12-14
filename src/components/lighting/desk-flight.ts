// Only the lamp owns the GPU resources. Moss requests one frozen backdrop
// after the descent sync, or at takeoff, and releases it behind the clouds.
export const deskFlights = new WeakMap<
  HTMLElement,
  (visible: boolean) => void
>();
