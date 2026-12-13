import { type RefObject, useContext, useEffect, useMemo } from "react";
import type { TimecarCardContent } from "@/cards/registry";
import type { CarGlow } from "@/components/lighting/car-glow";
import { isLampVisible } from "@/components/lighting/lamp-shadows";
import {
  LampDeskContext,
  preloadLampTexture,
} from "@/components/lighting/use-lamp-desk";
import { tw } from "@/lib/utils";

interface TimecarBodyProps {
  bodyRef: RefObject<HTMLDivElement | null>;
  content: TimecarCardContent;
  glow: CarGlow;
  height: number;
  isDomHidden: boolean;
  isLampOn: boolean;
  onLitFail: () => void;
  onLitReady: () => void;
  parked: boolean;
  width: number;
}

export const TimecarBody = ({
  bodyRef,
  content,
  glow,
  height,
  isDomHidden,
  isLampOn,
  onLitFail,
  onLitReady,
  parked,
  width,
}: TimecarBodyProps) => {
  const desk = useContext(LampDeskContext);
  const maps = useMemo(
    () => ({
      normal: content.normalMap,
      photo: content.image,
      prt: content.prtMap,
      surface: content.surfaceMap,
    }),
    [content.image, content.normalMap, content.prtMap, content.surfaceMap]
  );
  useEffect(() => {
    const element = bodyRef.current;
    if (
      isLampOn &&
      element &&
      isLampVisible(element.getBoundingClientRect(), 0)
    ) {
      for (const url of Object.values(maps)) {
        preloadLampTexture(url);
      }
    }
  }, [bodyRef, isLampOn, maps]);
  return (
    <div className="relative h-full w-full" ref={bodyRef}>
      <img
        alt=""
        className={tw(
          "pointer-events-none h-full w-full select-none",
          isDomHidden && "opacity-0"
        )}
        decoding="async"
        draggable={false}
        height={height}
        sizes={`${width}px`}
        src={content.image}
        srcSet={`${content.image2x} ${width * 2}w, ${content.image} ${width * 3}w`}
        width={width}
      />
      {desk ? (
        <desk.LitCar
          glow={glow}
          maps={maps}
          onFail={onLitFail}
          onReady={onLitReady}
          parked={parked}
        />
      ) : null}
    </div>
  );
};
