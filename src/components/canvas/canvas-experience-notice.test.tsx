import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CanvasExperienceNotice } from "./canvas-experience-notice";

describe("CanvasExperienceNotice", () => {
  it("waits for the entrance, then keeps its first answer", () => {
    const { rerender } = render(
      <CanvasExperienceNotice
        entrance="waiting"
        hidden={false}
        lightingMode="off"
        lightweight={false}
      />
    );
    expect(screen.queryByRole("note")).toBeNull();
    rerender(
      <CanvasExperienceNotice
        entrance="playing"
        hidden={false}
        lightingMode="off"
        lightweight={false}
      />
    );
    expect(screen.getByRole("note").textContent).toBe(
      "You are viewing a simplified version"
    );
    rerender(
      <CanvasExperienceNotice
        entrance="done"
        hidden
        lightingMode="lamp"
        lightweight={false}
      />
    );
    expect(screen.queryByRole("note")).toBeNull();
    const note = screen.getByRole("note", { hidden: true });
    expect(note.className).toContain("experience-notice-hidden");
  });

  it("shows nothing when the lamp came on", () => {
    render(
      <CanvasExperienceNotice
        entrance="playing"
        hidden={false}
        lightingMode="lamp"
        lightweight={false}
      />
    );
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("points phones and tablets to the desktop", () => {
    render(
      <CanvasExperienceNotice
        entrance="done"
        hidden={false}
        lightingMode="off"
        lightweight
      />
    );
    expect(screen.getByRole("note").textContent).toBe(
      "Get the full experience on desktop"
    );
  });
});
