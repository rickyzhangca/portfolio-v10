import { describe, expect, it } from "vitest";
import {
  CLOUD_BASE_HEIGHT,
  getMossEyeZ,
  getMossFlightDuration,
  getMossFlightPose,
  getMossFlightProgress,
  MOSS_CLOUD_SEAL,
} from "./moss-flight";
import { PLANE_LANDING_DELAY_MS } from "./plane-flight-poses";

const travel = (start: number, end: number) =>
  getMossFlightPose(end, "ascent").height -
  getMossFlightPose(start, "ascent").height;

describe("moss flight curve", () => {
  it.each([
    ["ascent", 572.986, 1516.3, 810.714],
    ["descent", 635.057, 1574.723, 790.22],
  ] as const)(
    "extends only the cloud crossing by half on %s",
    (direction, before, crossing, after) => {
      const top = CLOUD_BASE_HEIGHT + (1 - CLOUD_BASE_HEIGHT) * MOSS_CLOUD_SEAL;
      const duration = getMossFlightDuration(direction);
      const baseMs =
        getMossFlightProgress(CLOUD_BASE_HEIGHT, direction) * duration;
      const topMs = getMossFlightProgress(top, direction) * duration;
      expect(Math.min(baseMs, topMs)).toBeCloseTo(before, 1);
      expect(Math.abs(topMs - baseMs)).toBeCloseTo(crossing * 1.5, 1);
      expect(duration - Math.max(baseMs, topMs)).toBeCloseTo(after, 1);
      // The first half is mostly transparent mist. Keep its original timing.
      const middle = CLOUD_BASE_HEIGHT + (1 - CLOUD_BASE_HEIGHT) * 0.5;
      const middleMs = getMossFlightProgress(middle, direction) * duration;
      const mistMs = direction === "ascent" ? 1157 : 1260;
      expect(Math.abs(middleMs - baseMs)).toBeCloseTo(mistMs, -1);
      const billows = CLOUD_BASE_HEIGHT + (1 - CLOUD_BASE_HEIGHT) * 0.56;
      const billowsMs = getMossFlightProgress(billows, direction) * duration;
      expect(Math.abs(topMs - billowsMs)).toBeGreaterThan(800);
      if (direction === "descent") {
        expect(baseMs - PLANE_LANDING_DELAY_MS).toBeCloseTo(160, 0);
      }
    }
  );

  it.each(["ascent", "descent"] as const)(
    "keeps moving through fresh volume during %s",
    (direction) => {
      const duration = getMossFlightDuration(direction);
      const sign = direction === "ascent" ? 1 : -1;
      const eye = (ms: number) =>
        getMossEyeZ(getMossFlightPose(ms / duration, direction).cloud);
      // Sample 50ms windows through the billows. The old slow motion
      // covered only ~5 world px per window at the centre.
      for (let ms = 0; ms < duration; ms += 50) {
        const z = eye(ms);
        if (z >= -170 && z <= 380) {
          expect((eye(ms + 50) - z) * sign).toBeGreaterThan(18);
        }
      }
      expect(getMossEyeZ(0.66) - getMossEyeZ(0.52)).toBeGreaterThan(590);
    }
  );

  it("answers a departure at once, then builds speed", () => {
    const step = 0.005;
    const cruise = travel(0.5, 0.5 + step);
    expect(travel(0, step)).toBeGreaterThan(0);
    expect(travel(0, step)).toBeLessThan(cruise / 4);
    // Most of the cruise speed is reached within the first ~10% of the trip.
    expect(travel(0.1, 0.1 + step)).toBeGreaterThan(cruise * 0.75);
  });

  it("settles into the destination more gently than it leaves", () => {
    const step = 0.005;
    expect(travel(1 - step, 1)).toBeGreaterThan(0);
    expect(travel(1 - step, 1)).toBeLessThan(travel(0, step));
    // Compare the same 14.5ms windows on the original 2900ms clock.
    const scale = 2900 / getMossFlightDuration("ascent");
    const settle = 1 - 0.1 * scale;
    expect(travel(settle, settle + step * scale)).toBeLessThan(
      travel(0.15 * scale, (0.15 + step) * scale) * 0.75
    );
  });

  it("lingers in the cloud deck rather than holding a constant cruise", () => {
    expect(travel(0.45, 0.55)).toBeLessThan(travel(0.2, 0.3) * 0.85);
  });

  it("leaves the sky quickly and lands on the desk softly", () => {
    const descend = (start: number, end: number) =>
      getMossFlightPose(start, "descent").height -
      getMossFlightPose(end, "descent").height;
    expect(descend(0, 0.05)).toBeCloseTo(travel(0, 0.05));
    expect(descend(0.95, 1)).toBeCloseTo(travel(0.95, 1));
  });

  it("finds where either direction passes a height, so a reversal does not jump", () => {
    for (const progress of [0, 0.07, 0.31, 0.5, 0.88, 1]) {
      const { height } = getMossFlightPose(progress, "ascent");
      const back = getMossFlightProgress(height, "descent");
      expect(getMossFlightPose(back, "descent").height).toBeCloseTo(height, 9);
    }
  });
});
