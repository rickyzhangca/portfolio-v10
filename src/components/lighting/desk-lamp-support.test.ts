import { afterEach, describe, expect, it, vi } from "vitest";
import { isDeskLampSupported } from "./desk-lamp-support";

describe("isDeskLampSupported", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([undefined, {}, { gpu: undefined }, { gpu: {} }])(
    "skips the probe without a callable adapter API: %j",
    (environment) => {
      vi.stubGlobal("navigator", environment);
      expect(isDeskLampSupported()).toBe(false);
    }
  );

  it("allows the probe without browser hints, including on touch devices", () => {
    vi.stubGlobal("navigator", {
      gpu: { requestAdapter: async () => null },
      maxTouchPoints: 5,
    });
    expect(isDeskLampSupported()).toBe(true);
  });
});
