import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CanvasExperienceNotice,
  getExperienceGap,
} from "./canvas-experience-notice";

const supported = vi.hoisted(() => ({ value: false }));
vi.mock("@/components/lighting/desk-lamp-support", () => ({
  isDeskLampSupported: () => supported.value,
}));

afterEach(() => {
  supported.value = false;
});

describe("getExperienceGap", () => {
  it("names phones whatever the lighting", () => {
    expect(getExperienceGap(true, "lamp")).toBe("phone");
    expect(getExperienceGap(true, "off")).toBe("phone");
  });

  it("finds no gap once the lamp is on", () => {
    expect(getExperienceGap(false, "lamp")).toBeNull();
    expect(getExperienceGap(false, "nocturne")).toBeNull();
  });

  it("tells a skipped browser from a GPU that gave no adapter", () => {
    expect(getExperienceGap(false, "off")).toBe("browser");
    supported.value = true;
    expect(getExperienceGap(false, "off")).toBe("gpu");
  });
});

describe("CanvasExperienceNotice", () => {
  it("waits for the entrance, then keeps its first answer", () => {
    const { rerender } = render(
      <CanvasExperienceNotice
        compact={false}
        entrance="waiting"
        hidden={false}
        lightingMode="off"
      />
    );
    expect(screen.queryByRole("note")).toBeNull();
    rerender(
      <CanvasExperienceNotice
        compact={false}
        entrance="playing"
        hidden={false}
        lightingMode="off"
      />
    );
    expect(screen.getByRole("note").textContent).toBe(
      "Get the full experience in Chrome or Safari"
    );
    rerender(
      <CanvasExperienceNotice
        compact={false}
        entrance="done"
        hidden
        lightingMode="lamp"
      />
    );
    const note = screen.getByRole("note");
    expect(note.className).toContain("experience-notice-hidden");
  });

  it("shows nothing when the lamp came on", () => {
    render(
      <CanvasExperienceNotice
        compact={false}
        entrance="playing"
        hidden={false}
        lightingMode="lamp"
      />
    );
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("points phones to the desktop", () => {
    render(
      <CanvasExperienceNotice
        compact
        entrance="done"
        hidden={false}
        lightingMode="off"
      />
    );
    expect(screen.getByRole("note").textContent).toBe(
      "Get the full experience on desktop"
    );
  });
});
