import processUrl from "@/assets/swag/bag-process.webp?no-inline";
import foldsUrl from "@/assets/swag/bag-wrinkles.png";
import { type BagSimulation, createBagSimulation } from "@/lib/swag-bag";
import { BagAtlasError, type BagTile, getBagAtlas } from "./bag-preview";
import {
  FOLD_CELL,
  FOLD_LEVELS,
  loadImage,
  PROCESS_CELL,
  PROCESS_LEVELS,
} from "./swag-bag-controller-config";
import {
  type BagPrint,
  createSwagBagRenderer,
  type SwagBagRenderer,
} from "./swag-bag-renderer";

/**
 * Loads the stickers and the baked folds and sealing marks, then builds the
 * renderer and the simulation.
 */
export const prepareBag = async (
  canvas: HTMLCanvasElement,
  tiles: readonly BagTile[],
  print: BagPrint,
  isOpen: () => boolean
) => {
  const { density, url } = getBagAtlas();
  const [foldImage, processImage, atlas] = await Promise.all([
    loadImage(foldsUrl),
    loadImage(processUrl),
    loadImage(url).catch((cause: unknown) => {
      throw new BagAtlasError(`Could not decode ${url}`, { cause });
    }),
  ]);
  const aspects = tiles.map((tile) => tile.aspect);
  const renderer: SwagBagRenderer | null = createSwagBagRenderer(
    canvas,
    atlas,
    tiles,
    print,
    {
      folds: { cell: FOLD_CELL, image: foldImage, levels: FOLD_LEVELS },
      process: {
        cell: PROCESS_CELL,
        image: processImage,
        levels: PROCESS_LEVELS,
      },
    }
  );
  if (!renderer) {
    throw new Error("WebGL2 unavailable");
  }
  const simulation: BagSimulation = createBagSimulation(aspects, {
    open: isOpen(),
  });
  // Zoom can take a 1x desk past native size. Keep drawing the old sheet
  // until the sharper one arrives, without resetting the simulation.
  let requestedRetina = density === 2;
  const sharpen = (scale: number, wake: () => void) => {
    if (requestedRetina || scale <= 1) {
      return;
    }
    requestedRetina = true;
    loadImage(getBagAtlas(2).url)
      .then((image) => {
        renderer.setAtlas(image);
        wake();
      })
      .catch((error: unknown) =>
        console.warn("Could not sharpen bag previews", error)
      );
  };
  return { renderer, sharpen, simulation };
};
