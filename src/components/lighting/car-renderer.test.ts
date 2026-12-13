import { describe, expect, it } from "vitest";
import { packPrtStrip } from "./car-renderer";
import { PRT_LAYERS, PRT_TILES } from "./car-renderer-textures";

describe("packPrtStrip", () => {
  it("packs the grayscale tiles across multiple rows into RGBA layers, four tiles each", () => {
    const tileWidth = 2;
    const tileHeight = 2;
    const stripWidth = tileWidth * PRT_TILES;
    const source = new Uint8ClampedArray(stripWidth * tileHeight * 4);

    // Give each (tile, x, y) a distinct value so row stride and tile offsets are both verified.
    for (let y = 0; y < tileHeight; y += 1) {
      for (let tile = 0; tile < PRT_TILES; tile += 1) {
        for (let x = 0; x < tileWidth; x += 1) {
          const offset = (y * stripWidth + tile * tileWidth + x) * 4;
          const value = tile * 16 + y * 4 + x + 1;
          source[offset] = value;
          source[offset + 1] = value;
          source[offset + 2] = value;
          source[offset + 3] = 255;
        }
      }
    }

    const { packed, tileWidth: outWidth } = packPrtStrip(
      source,
      stripWidth,
      tileHeight
    );

    expect(outWidth).toBe(tileWidth);
    expect(PRT_LAYERS).toBe(4);
    const layerBytes = tileWidth * tileHeight * 4;
    expect(packed).toHaveLength(layerBytes * PRT_LAYERS);

    // Pixel (x=1, y=1): y * 4 + x + 1 = 6; layer n holds tiles 4n..4n+3.
    const pixelOffset = (1 * tileWidth + 1) * 4;
    const layer = (index: number) => {
      const start = index * layerBytes + pixelOffset;
      return [...packed.slice(start, start + 4)];
    };
    expect(layer(0)).toEqual([6, 16 + 6, 32 + 6, 48 + 6]);
    expect(layer(1)).toEqual([64 + 6, 80 + 6, 96 + 6, 112 + 6]);
    expect(layer(2)).toEqual([128 + 6, 144 + 6, 160 + 6, 176 + 6]);
    // The height tile is the 15th; the layer's last channel stays empty.
    expect(layer(3)).toEqual([192 + 6, 208 + 6, 224 + 6, 0]);
  });
});
