import { describe, expect, it } from "vitest";
import { packReliefStrip, RELIEF_TILES } from "./folder-renderer-relief";

describe("packReliefStrip", () => {
  it("puts each grey tile of the strip in its own channel", () => {
    const tileWidth = 3;
    const height = 2;
    const stripWidth = tileWidth * RELIEF_TILES;
    const source = new Uint8ClampedArray(stripWidth * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let tile = 0; tile < RELIEF_TILES; tile += 1) {
        for (let x = 0; x < tileWidth; x += 1) {
          const offset = (y * stripWidth + tile * tileWidth + x) * 4;
          source.fill(tile * 50 + y * 10 + x + 1, offset, offset + 3);
          source[offset + 3] = 255;
        }
      }
    }

    const { packed, tileWidth: outWidth } = packReliefStrip(
      source,
      stripWidth,
      height
    );

    expect(outWidth).toBe(tileWidth);
    expect(packed).toHaveLength(tileWidth * height * 4);
    // Pixel (x=2, y=1): y * 10 + x + 1 = 13 in every tile.
    const offset = (1 * tileWidth + 2) * 4;
    expect([...packed.slice(offset, offset + 4)]).toEqual([13, 63, 113, 163]);
  });
});
