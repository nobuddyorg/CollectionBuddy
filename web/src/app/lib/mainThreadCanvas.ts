import type { ContextOfSize } from './rotationJob';

/** A 2D context of a size on a fresh page canvas, for browsers whose worker cannot draw. */
export const onMainThread: ContextOfSize<CanvasRenderingContext2D> = (size) =>
  Object.assign(document.createElement('canvas'), size).getContext('2d', {
    willReadFrequently: true,
  });

/** The canvas losslessly as PNG, or a failure where it encodes nothing. */
export function pngOf(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (encoded) =>
        encoded
          ? resolve(encoded)
          : reject(new Error('The canvas encoded nothing')),
      'image/png',
    );
  });
}
