import { packReceiverProxies } from "./desk-proxies";
import { readCoverOpen, readCoverOpenAngle } from "./folder-renderer-cards";
import { hexToSrgb, hexToTintRgb } from "./folder-renderer-color";
import {
  FOLDER_CARD_INV_OFFSET,
  FOLDER_CASTERS_OFFSET,
  FOLDER_FLOATS,
  FOLDER_HINGE_OFFSET,
  FOLDER_RIG_OFFSET,
} from "./folder-renderer-constants";
import { createLiveCardTracker } from "./folder-renderer-live";
import { loadFolderTextures } from "./folder-renderer-load";
import {
  createBakeTracker,
  createPocketTracker,
  encodeBakePass,
  encodeInnerPasses,
  encodeMainPass,
} from "./folder-renderer-passes";
import { createFolderTargets } from "./folder-renderer-targets";
import type {
  AttachFolderOptions,
  FolderSurface,
} from "./folder-renderer-types";
import {
  createFolderUniformContext,
  packFolderUniforms,
} from "./folder-renderer-uniforms";
import { configureCanvas, getFrameEncoder } from "./gpu";
import { packStudioRig } from "./lighting-rig";
import { packOakReceiver } from "./oak-receiver";

/** Only the final pass overhangs the cover by `FOLDER_CANVAS_MARGIN`. */
export const attachFolder = async ({
  canvas,
  cardPreviews,
  coverRepulsionEl,
  glows,
  logo,
  material,
  optics,
  pattern,
  signal,
  size,
  stackRootEl,
}: AttachFolderOptions): Promise<FolderSurface> => {
  const isTransmissive = optics !== null;

  const textures = await loadFolderTextures({
    cardPreviews,
    glows,
    isTransmissive,
    logo,
    material,
    signal,
    size,
  });
  const { shared } = textures;

  const {
    gpu,
    value: {
      bakePipeline,
      blurHPipeline,
      blurVPipeline,
      compositeInnerPipeline,
      pipeline,
    },
  } = shared;

  const {
    bakeBindGroup,
    bakedTexture,
    bakedView,
    getMain,
    blurHBindGroup,
    blurVBindGroup,
    buffer,
    gap,
    getPocket,
    innerBlurTex,
    innerBlurView,
    innerRawTex,
    innerRawView,
    innerTempTex,
    innerTempView,
  } = createFolderTargets({
    isTransmissive,
    ...textures,
    size,
  });

  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(FOLDER_FLOATS);
  const { getLiveCount, liveMatrices, syncLiveCards } = createLiveCardTracker({
    coverRepulsionEl,
    isTransmissive,
    size,
    stackRootEl,
  });

  const uniformContext = createFolderUniformContext({
    cardPreviews,
    glows,
    logo,
    material,
    optics,
    pattern,
  });

  const bake = createBakeTracker();
  const pocket = getPocket && createPocketTracker(data);

  return {
    destroy: () => {
      context.unconfigure();
      buffer.destroy();
      bakedTexture.destroy();
      textures.logoTexture.destroy();
      textures.reliefTexture.destroy();
      textures.seam.destroy();
      textures.glowTexture.destroy();
      textures.innerCardsTexture.destroy();
      innerRawTex.destroy();
      innerTempTex?.destroy();
      innerBlurTex.destroy();
    },
    render: (frame) => {
      // Ensure live card matrices reflect any DOM update right before GPU upload.
      syncLiveCards();
      const tint = hexToTintRgb(frame.tint);
      const boardBaseRgb = hexToSrgb(frame.boardBase);
      packFolderUniforms(
        data,
        frame,
        uniformContext,
        tint,
        boardBaseRgb,
        getLiveCount()
      );
      data.set(liveMatrices, FOLDER_CARD_INV_OFFSET);
      const oak = isTransmissive && frame.rig.oakDesk;
      data[FOLDER_HINGE_OFFSET] = readCoverOpenAngle(
        readCoverOpen(stackRootEl)
      );
      packOakReceiver(data, FOLDER_HINGE_OFFSET, canvas.parentElement, oak);
      const compositeInnerBindGroup = getPocket?.(oak);
      packStudioRig(frame.rig, data, FOLDER_RIG_OFFSET);
      packReceiverProxies(frame.shadows, data, FOLDER_CASTERS_OFFSET);
      gpu.device.queue.writeBuffer(buffer, 0, data);

      if (
        canvas.width !== frame.pixelWidth ||
        canvas.height !== frame.pixelHeight
      ) {
        canvas.width = frame.pixelWidth;
        canvas.height = frame.pixelHeight;
      }

      const sharedEncoder = getFrameEncoder(gpu.device);
      const encoder = sharedEncoder ?? gpu.device.createCommandEncoder();

      if (bake.isStale(frame)) {
        encodeBakePass(encoder, bakePipeline, bakeBindGroup, bakedView);
        bake.record(frame);
      }

      if (
        compositeInnerBindGroup &&
        gap &&
        blurHBindGroup &&
        blurVBindGroup &&
        innerTempView &&
        pocket?.isStale(compositeInnerBindGroup)
      ) {
        gap.prepare(encoder, frame);
        encodeInnerPasses(encoder, {
          blurHBindGroup,
          blurHPipeline,
          blurVBindGroup,
          blurVPipeline,
          compositeInnerBindGroup,
          compositeInnerPipeline,
          innerBlurView,
          innerRawView,
          innerTempView,
        });
        pocket.record(compositeInnerBindGroup);
      }

      encodeMainPass(encoder, context, pipeline, getMain(oak));

      if (!sharedEncoder) {
        gpu.device.queue.submit([encoder.finish()]);
      }
    },
    syncLiveCards,
  };
};
export * from "./folder-renderer-exports";
