import { act, render } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DesktopCanvasContentProvider } from "@/components/canvas/desktop-canvas-content";
import { FunProjectGroup } from "@/components/groups/fun-project-group";
import { paperPlaneVariantAtom, planeClearanceAtom } from "@/context/atoms";
import { PLANE_HEIGHT, PLANE_WIDTH } from "@/lib/origami-plane";
import { PLANE_ROTATED_AABB_WIDTH } from "@/lib/plane-clearance";
import { REST_YAW_RAD } from "@/lib/plane-flight-math";
import { createMockFunStack } from "@/test-utils/test-helpers";
import { measurePlaneClearance } from "./paper-plane-clearance";

const ROTATED_HEIGHT =
  PLANE_WIDTH * Math.abs(Math.sin(REST_YAW_RAD)) +
  PLANE_HEIGHT * Math.abs(Math.cos(REST_YAW_RAD));

interface ItemSpec {
  id: string;
  rect: DOMRect;
  repulsionTransform?: string;
  zIndex: number;
}

const createScene = (planeZ: number, others: readonly ItemSpec[]) => {
  const scene = document.createElement("div");
  const planeItem = document.createElement("div");
  planeItem.className = "canvas-entrance-item";
  planeItem.dataset.canvasItemId = "fun-projects-stack";
  planeItem.style.zIndex = String(planeZ);
  const planeEl = document.createElement("div");
  planeEl.dataset.paperPlane = "";
  vi.spyOn(planeEl, "getBoundingClientRect").mockReturnValue(
    new DOMRect(500, 400, PLANE_ROTATED_AABB_WIDTH, ROTATED_HEIGHT)
  );
  planeItem.append(planeEl);
  scene.append(planeItem);

  for (const spec of others) {
    const item = document.createElement("div");
    item.className = "canvas-entrance-item";
    item.dataset.canvasItemId = spec.id;
    item.style.zIndex = String(spec.zIndex);
    const outer = document.createElement("div");
    if (spec.repulsionTransform) {
      outer.style.transform = spec.repulsionTransform;
    }
    const face = document.createElement("div");
    face.dataset.deskFace = "";
    vi.spyOn(face, "getBoundingClientRect").mockReturnValue(spec.rect);
    outer.append(face);
    item.append(outer);
    scene.append(item);
  }

  document.body.append(scene);
  return planeEl;
};

describe("paper plane hover and variant clearance", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("nudges multiple higher overlapping blockers outward while leaving non-contacting items untouched", () => {
    // Plane center ≈ (732, 569).
    const planeEl = createScene(6, [
      // Left blocker overlapping the tail/upper wing
      { id: "blocker-left", rect: new DOMRect(520, 470, 170, 150), zIndex: 9 },
      // Bottom-right blocker overlapping the lower wing/nose
      {
        id: "blocker-right",
        rect: new DOMRect(740, 560, 160, 150),
        zIndex: 10,
      },
      // Nearby item sitting clearly beside the plane (no contact)
      { id: "non-contact", rect: new DOMRect(960, 500, 180, 200), zIndex: 11 },
      // Lower item overlapping the plane (should not move on hover)
      { id: "lower-item", rect: new DOMRect(640, 500, 140, 140), zIndex: 2 },
    ]);

    const { higherBlockerFaces, offsets } = measurePlaneClearance(
      planeEl,
      "arrowhead",
      "hover"
    );
    expect(higherBlockerFaces).toHaveLength(2);
    expect(offsets.has("non-contact")).toBe(false);
    expect(offsets.has("lower-item")).toBe(false);

    const leftPush = offsets.get("blocker-left");
    const rightPush = offsets.get("blocker-right");
    expect(leftPush).toBeDefined();
    expect(rightPush).toBeDefined();
    // Each blocker is nudged away in its own direction (left vs right/down).
    expect(leftPush?.x).toBeLessThan(0);
    expect(Math.hypot(rightPush?.x ?? 0, rightPush?.y ?? 0)).toBeGreaterThan(
      20
    );
    expect((rightPush?.x ?? 0) > 0 || (rightPush?.y ?? 0) > 0).toBe(true);
  });

  it("subtracts an item's live repulsion transform so re-hovering computes full resting clearance", () => {
    const restRect = new DOMRect(620, 500, 140, 140);
    const resting = measurePlaneClearance(
      createScene(6, [{ id: "blocker", rect: restRect, zIndex: 9 }]),
      "arrowhead",
      "hover"
    ).offsets.get("blocker");
    document.body.innerHTML = "";

    // Same blocker currently displaced by (-80, 20) mid-return.
    const movedRect = new DOMRect(540, 520, 140, 140);
    const rehovered = measurePlaneClearance(
      createScene(6, [
        {
          id: "blocker",
          rect: movedRect,
          repulsionTransform: "matrix(1, 0, 0, 1, -80, 20)",
          zIndex: 9,
        },
      ]),
      "arrowhead",
      "hover"
    ).offsets.get("blocker");

    expect(resting).toBeDefined();
    expect(rehovered?.x).toBeCloseTo(resting?.x ?? 0, 2);
    expect(rehovered?.y).toBeCloseTo(resting?.y ?? 0, 2);
  });

  it("clears the full 3D perspective-magnified hover wingtip, not just the 2D fallback", () => {
    const spec = {
      id: "about",
      rect: new DOMRect(520, 440, 120, 300),
      zIndex: 9,
    };
    const litPush = measurePlaneClearance(
      createScene(6, [spec]),
      "arrowhead",
      "hover",
      true
    ).offsets.get("about");
    document.body.innerHTML = "";
    const domPush = measurePlaneClearance(
      createScene(6, [spec]),
      "arrowhead",
      "hover",
      false
    ).offsets.get("about");
    expect(Math.hypot(litPush?.x ?? 0, litPush?.y ?? 0)).toBeGreaterThan(
      Math.hypot(domPush?.x ?? 0, domPush?.y ?? 0) + 20
    );
  });

  it("clears both higher and lower items overlapping the unfolded flat sheet in sheet mode", () => {
    const planeEl = createScene(6, [
      { id: "lower", rect: new DOMRect(620, 430, 160, 120), zIndex: 1 },
      { id: "far", rect: new DOMRect(1200, 900, 160, 160), zIndex: 9 },
    ]);
    const { offsets } = measurePlaneClearance(planeEl, "basic-dart", "sheet");
    expect(offsets.has("lower")).toBe(true);
    expect(offsets.has("far")).toBe(false);
  });

  it("raises the plane and applies morph repulsion when switching variants", () => {
    vi.useFakeTimers();
    const store = createStore();
    const onBringToFront = vi.fn();
    render(
      <Provider store={store}>
        <DesktopCanvasContentProvider>
          <FunProjectGroup
            dragDisabled={false}
            item={createMockFunStack("fun-projects-stack")}
            onBringToFront={onBringToFront}
            onPositionUpdate={vi.fn()}
            repulsionOffset={{ x: 0, y: 0 }}
            scale={1}
          />
        </DesktopCanvasContentProvider>
      </Provider>
    );
    expect(store.get(planeClearanceAtom)).toBeNull();
    act(() => store.set(paperPlaneVariantAtom, "basic-dart"));
    expect(store.get(planeClearanceAtom)?.kind).toBe("morph");
    expect(onBringToFront).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(500));
    expect(store.get(planeClearanceAtom)).toBeNull();
  });
});
