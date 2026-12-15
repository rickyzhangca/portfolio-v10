import { describe, expect, it } from "vitest";
import { createCloudCadence } from "./moss-cloud-cadence";

const camera = { centerX: 1200, centerY: 800, zoom: 1 };

describe("Moss cloud cadence", () => {
  it("keeps a frozen sky through media updates but refreshes on scene changes", () => {
    const step = createCloudCadence(true);
    const frame = { camera, timeSeconds: 0 };
    expect(step(frame, false)).not.toBeNull();
    const media = {
      ...frame,
      pointerActive: true,
      slideMix: 0.5,
      timeSeconds: 10,
    };
    expect(step(media, false)).toBeNull();
    expect(step(media, true)).not.toBeNull();
    const zoom = { ...media, camera: { ...camera, zoom: 1.2 } };
    expect(step(zoom, false)).not.toBeNull();
    expect(step({ ...zoom, night: true }, false)).not.toBeNull();
  });

  it.each([30, 60, 120])(
    "advances the wake at 30 Hz under a %i Hz foreground",
    (hz) => {
      const step = createCloudCadence();
      const updates: number[] = [];
      for (let i = 0; i < hz; i += 1) {
        const dt = step(
          { camera, slideMix: i / hz, timeSeconds: i / hz },
          false
        );
        if (dt !== null) {
          updates.push(dt);
        }
      }
      expect(updates).toHaveLength(30);
      expect(updates[1]).toBeCloseTo(1 / 30);
    }
  );

  it("never reuses a stale frame after flight, input, lighting or target changes", () => {
    const step = createCloudCadence();
    const frame = { camera, timeSeconds: 0 };
    expect(step({ ...frame, flying: true }, false)).not.toBeNull();
    expect(step(frame, false)).not.toBeNull();
    expect(step(frame, false)).toBeNull();
    expect(step(frame, true)).not.toBeNull();
    expect(step({ ...frame, pointerActive: true }, false)).not.toBeNull();
    expect(step({ ...frame, night: true }, false)).not.toBeNull();
    expect(
      step({ ...frame, night: true, camera: { ...camera, zoom: 1.1 } }, false)
    ).not.toBeNull();
  });
});
