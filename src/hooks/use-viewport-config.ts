import { useCallback, useMemo } from "react";
import type { RepulsionConfig } from "@/lib/repulsion";

interface ViewportDimensions {
  height: number;
  width: number;
}

interface UseViewportConfigOptions {
  baseRepulsionConfig: RepulsionConfig;
  viewportDimensions: ViewportDimensions;
}

/**
 * Hook to compute viewport-proportional configuration values.
 * Centralizes responsive calculations that depend on viewport size.
 */
export const useViewportConfig = ({
  viewportDimensions,
  baseRepulsionConfig,
}: UseViewportConfigOptions) => {
  // Calculate viewport-proportional repulsion values for doc modal mode
  const getModalRepulsionConfig = useCallback(
    (viewportWidth: number, viewportHeight: number): RepulsionConfig => {
      const maxDimension = Math.max(viewportWidth, viewportHeight);

      return {
        radiusPx: maxDimension * 2.5,
        strengthPx: maxDimension * 0.36,
      };
    },
    []
  );

  const effectiveRepulsionConfig = useMemo(() => {
    const modalConfig = getModalRepulsionConfig(
      viewportDimensions.width,
      viewportDimensions.height
    );

    return {
      radiusPx: Math.max(baseRepulsionConfig.radiusPx, modalConfig.radiusPx),
      strengthPx: Math.max(
        baseRepulsionConfig.strengthPx,
        modalConfig.strengthPx
      ),
    };
  }, [baseRepulsionConfig, viewportDimensions, getModalRepulsionConfig]);

  return {
    getModalRepulsionConfig,
    effectiveRepulsionConfig,
  };
};
