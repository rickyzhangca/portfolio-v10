import { expect, it } from "vitest";
import {
  FOLDER_CARD_INV_OFFSET,
  FOLDER_FLOATS,
  FOLDER_HINGE_OFFSET,
  FOLDER_RIG_OFFSET,
} from "./folder-renderer-constants";
import { createPocketTracker } from "./folder-renderer-passes";

it("reuses the pocket across relighting but not a changed card or night mix", () => {
  const data = new Float32Array(FOLDER_FLOATS);
  const pocket = createPocketTracker(data);
  const group = {} as GPUBindGroup;
  expect(pocket.isStale(group)).toBe(true);
  pocket.record(group);
  data[4] = 120;
  data[FOLDER_RIG_OFFSET] = 1;
  data[47] = 0.5;
  expect(pocket.isStale(group)).toBe(false);

  data[FOLDER_CARD_INV_OFFSET + 3] = 0.8;
  expect(pocket.isStale(group)).toBe(true);
  pocket.record(group);
  expect(pocket.isStale(group)).toBe(false);
  data[11] = 0.4;
  expect(pocket.isStale(group)).toBe(true);
});

it("tracks oak stock replacement and motion relative to the grain, not the room", () => {
  const data = new Float32Array(FOLDER_FLOATS);
  const pocket = createPocketTracker(data);
  const oak = {} as GPUBindGroup;
  data[FOLDER_HINGE_OFFSET + 1] = 1043;
  pocket.record(oak);
  data[FOLDER_HINGE_OFFSET + 8] = 0.25;
  expect(pocket.isStale(oak)).toBe(false);
  expect(pocket.isStale({} as GPUBindGroup)).toBe(true);
  data[FOLDER_HINGE_OFFSET + 2] = 45;
  expect(pocket.isStale(oak)).toBe(true);
  pocket.record(oak);
  data[FOLDER_HINGE_OFFSET + 7] = 0.96;
  expect(pocket.isStale(oak)).toBe(true);
});
