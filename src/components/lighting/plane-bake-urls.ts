import arrowheadMapsUrl from "@/assets/paper-plane/arrowhead-maps.webp?no-inline";
import arrowheadPrtUrl from "@/assets/paper-plane/arrowhead-prt.webp?no-inline";
import basicDartMapsUrl from "@/assets/paper-plane/basic-dart-maps.webp?no-inline";
import basicDartPrtUrl from "@/assets/paper-plane/basic-dart-prt.webp?no-inline";
import type { PaperPlaneVariant } from "@/lib/origami-plane";

export const VARIANT_BAKE_URLS: Record<
  PaperPlaneVariant,
  { maps: string; prt: string }
> = {
  arrowhead: { maps: arrowheadMapsUrl, prt: arrowheadPrtUrl },
  "basic-dart": { maps: basicDartMapsUrl, prt: basicDartPrtUrl },
};
