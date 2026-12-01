import { ownTransparency } from './cutoutImage';
import { adjustPixels, type Adjustment } from './photoAdjustment';
import type { Dimensions } from './photoDimensions';
import {
  contextFor,
  offscreen,
  pixelsOf,
  withBitmap,
  type ContextOfSize,
  type Drawing,
} from './rotationJob';

/** Bakes brightness, contrast and saturation into a stored photo, in the one photo worker. */
export type AdjustRequest = {
  kind: 'adjust';
  file: Blob;
  adjustment: Adjustment;
};

/** The adjusted photo, losslessly as PNG: the upload compresses it once, as every photo is. */
export type Adjusted = { blob: Blob; transparent: boolean };

export type AdjustAnswer = Adjusted | { error: string };

/** The photo adjusted pixel by pixel on a canvas of its own size; a cut-out stays see-through. */
export function drawAdjusted<Context extends Drawing>(
  photo: CanvasImageSource & Dimensions,
  {
    adjustment,
    contextOfSize,
  }: { adjustment: Adjustment; contextOfSize: ContextOfSize<Context> },
): { canvas: Context['canvas']; transparent: boolean } {
  const size = { width: photo.width, height: photo.height };
  const pixels = adjustPixels(pixelsOf(photo, contextOfSize), adjustment);
  const drawing = contextFor(size, contextOfSize);
  drawing.putImageData(new ImageData(pixels, size.width, size.height), 0, 0);
  return {
    canvas: drawing.canvas,
    transparent: ownTransparency(pixels) !== null,
  };
}

/** The photo worker's adjustment, on an OffscreenCanvas. */
export function adjustOffscreen(request: AdjustRequest): Promise<Adjusted> {
  return withBitmap(request.file, async (bitmap) => {
    const { canvas, transparent } = drawAdjusted(bitmap, {
      adjustment: request.adjustment,
      contextOfSize: offscreen,
    });
    return {
      blob: await canvas.convertToBlob({ type: 'image/png' }),
      transparent,
    };
  });
}
