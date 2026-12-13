import { createContext, useEffect, useState } from "react";
import { preload } from "react-dom";
import mapsUrl from "@/assets/id1/id1-maps.webp?no-inline";
import prtUrl from "@/assets/id1/id1-prt.webp?no-inline";

type LampDesk = typeof import("./lamp-desk");
export const LampDeskContext = createContext<LampDesk | null>(null);

export const preloadLampTexture = (url: string) =>
  preload(url, { as: "image" });

// Mount the room and its surfaces in one commit, without a Suspense retry
// per card. The room's first shadow already holds the entrance until then.
export function useLampDesk(enabled: boolean) {
  const [desk, setDesk] = useState<LampDesk | null>(null);
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  useEffect(() => {
    if (!enabled || desk) {
      return;
    }
    let active = true;
    import("./lamp-desk").then(
      (module) => {
        if (active) {
          setDesk(module);
        }
      },
      (error: unknown) => {
        if (active) {
          setFailure({ error });
        }
      }
    );
    preloadLampTexture(mapsUrl);
    preloadLampTexture(prtUrl);
    return () => {
      active = false;
    };
  }, [desk, enabled]);
  if (failure) {
    throw failure.error;
  }
  return enabled ? desk : null;
}
