import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bagTiles } from "@/assets/swag/bag-atlas";
import { shuffledSwags as swags } from "@/assets/swag/swag";
import { getBagTiles } from "./bag-preview";
import { SwagBagContext } from "./swag-bag-context";
import { SwagCoverCard } from "./swag-cover-card";

afterEach(() => vi.restoreAllMocks());

describe("SwagCoverCard", () => {
  it("keeps the atlas in step with the whitelist and the shuffled order", () => {
    const allowed = swags.filter((swag) => swag.isTextFree);
    expect(new Set(bagTiles.keys())).toEqual(
      new Set(allowed.map(({ src }) => src))
    );
    expect(getBagTiles(swags).map(({ src }) => src)).toEqual(
      allowed.map(({ src }) => src)
    );
  });

  it("prints the title and shows the plain bag until the lit one draws", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 180, 240)
    );
    const { container } = render(
      <SwagBagContext.Provider
        value={{ backCanvas: null, isExpanded: false, isPeeking: false, swags }}
      >
        <SwagCoverCard content={{ content: "My swag collection" }} />
      </SwagBagContext.Provider>
    );

    expect(screen.getAllByText("My swag collection").length).toBeGreaterThan(0);
    const bag = container.querySelector("[data-swag-bag]");
    expect(bag?.getAttribute("data-swag-bag")).toBe("pending");
    expect(container.querySelectorAll("img")).toHaveLength(0);
    const tiles = [...container.querySelectorAll("span")].filter(
      (span) => span.style.backgroundImage
    );
    expect(
      new Set(tiles.map(({ style }) => style.backgroundPosition)).size
    ).toBe(bagTiles.size);
    expect(container.querySelector("canvas")?.className).toContain("opacity-0");
  });

  it("casts a lamp shadow only while the lamp is on", () => {
    const { container } = render(
      <SwagCoverCard content={{ content: "My swag collection" }} />
    );
    const bag = container.querySelector("[data-swag-bag]");
    expect(bag?.hasAttribute("data-lamp-shadow")).toBe(false);
  });
});
