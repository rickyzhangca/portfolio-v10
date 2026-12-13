import { bagTiles } from "@/assets/swag/bag-atlas";
import atlasUrl from "@/assets/swag/bag-atlas.webp";
import retinaUrl from "@/assets/swag/bag-atlas-2x.webp";
import type { SwagItem } from "@/types/canvas";

export interface BagTile {
  aspect: number;
  src: string;
  x: number;
  y: number;
}

export class BagAtlasError extends Error {}

export const getBagAtlas = (scale = window.devicePixelRatio) =>
  scale > 1 ? { density: 2, url: retinaUrl } : { density: 1, url: atlasUrl };

export function getBagTiles(swags: readonly SwagItem[]): BagTile[] {
  return swags
    .filter((swag) => swag.isTextFree)
    .map(({ src }) => {
      const tile = bagTiles.get(src);
      if (!tile) {
        throw new Error(
          `Missing bag preview for ${src}. Run node scripts/generate-swag-atlas.mjs`
        );
      }
      return { ...tile, src };
    });
}
