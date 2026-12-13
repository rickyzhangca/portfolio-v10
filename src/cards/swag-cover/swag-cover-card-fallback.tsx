import {
  ATLAS_HEIGHT,
  ATLAS_WIDTH,
  TILE_HEIGHT,
} from "@/assets/swag/bag-atlas";
import {
  BAG_RADIUS,
  BAG_TITLE_BASELINE,
  BAG_TITLE_SIZE,
  BAG_WINDOW,
  BAG_ZIP_BAND,
  BAG_ZIP_GAP,
  BAG_ZIP_Y,
  getBagPileSlots,
} from "@/lib/swag-bag";
import { type BagTile, getBagAtlas } from "./bag-preview";

/**
 * The plain bag, for browsers without WebGL2 and until the lit one has drawn
 * its first frame: satin silver, the zip, the title and the window showing
 * the top of the pile.
 */
export const FallbackBag = ({
  atlasFailed,
  tiles,
  title,
}: {
  atlasFailed: boolean;
  tiles: readonly BagTile[];
  title: string;
}) => {
  const slots = getBagPileSlots(tiles.length);
  const { density, url } = getBagAtlas();
  return (
    <div
      aria-hidden
      className="absolute inset-0 overflow-hidden bg-[linear-gradient(165deg,#dfe0e2,#c9cbce_35%,#d8d9dc_60%,#bfc1c5)] brightness-[calc(1_-_0.55*var(--night))]"
      style={{ borderRadius: BAG_RADIUS }}
    >
      <div
        className="absolute inset-x-0 bg-black/5"
        style={{
          height: BAG_ZIP_GAP + 2 * BAG_ZIP_BAND,
          top: BAG_ZIP_Y - BAG_ZIP_BAND,
        }}
      />
      {[BAG_ZIP_Y, BAG_ZIP_Y + BAG_ZIP_GAP].map((top) => (
        <div
          className="absolute inset-x-0 h-[1.5px] bg-black/12 shadow-[0_1px_0_rgb(255_255_255/0.5)]"
          key={top}
          style={{ top: top - 1 }}
        />
      ))}
      <div
        className="absolute overflow-hidden bg-[#3c3e42]"
        style={{
          borderRadius: BAG_WINDOW.radius,
          height: BAG_WINDOW.height,
          left: BAG_WINDOW.x,
          top: BAG_WINDOW.y,
          width: BAG_WINDOW.width,
        }}
      >
        {tiles.map(({ aspect, src, x, y }, index) => {
          const width = Math.round(TILE_HEIGHT * aspect * density) / density;
          const slot = slots[index];
          if (!slot) {
            return null;
          }
          return (
            <span
              className="absolute -translate-1/2 bg-no-repeat drop-shadow-[0.5px_1px_1.5px_rgb(0_0_0/0.3)]"
              key={src}
              style={{
                ...(atlasFailed
                  ? {
                      backgroundImage: `url("${src}")`,
                      backgroundPosition: "center",
                      backgroundSize: "contain",
                    }
                  : {
                      backgroundImage: `url("${url}")`,
                      backgroundPosition: `${(100 * x) / (ATLAS_WIDTH - width)}% ${(100 * y) / (ATLAS_HEIGHT - TILE_HEIGHT)}%`,
                      backgroundSize: `${(100 * ATLAS_WIDTH) / width}% ${(100 * ATLAS_HEIGHT) / TILE_HEIGHT}%`,
                    }),
                height: slot.height,
                left: slot.x - BAG_WINDOW.x,
                rotate: `${slot.angle}deg`,
                top: slot.y - BAG_WINDOW.y,
                width: slot.height * aspect,
              }}
            />
          );
        })}
        <div className="absolute inset-0 bg-[linear-gradient(150deg,rgb(255_255_255/0.28),transparent_40%,rgb(255_255_255/0.1)_70%,transparent)]" />
      </div>
      <p
        className="absolute leading-none font-bold tracking-[-0.35px] whitespace-nowrap text-[#121212]"
        style={{
          fontSize: BAG_TITLE_SIZE,
          left: BAG_WINDOW.x,
          // Line box top, from the canvas's alphabetic baseline.
          top: BAG_TITLE_BASELINE - BAG_TITLE_SIZE * 0.86,
        }}
      >
        {title}
      </p>
    </div>
  );
};
