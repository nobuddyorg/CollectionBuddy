import type { Size } from './cutoutImage';

/** DINOv2's input side: the export's preprocessor_config.json crops 224 from a shortest edge of 256. */
export const FINGERPRINT_INPUT = 224;

/** Values in one fingerprint: DINOv2 ViT-S/14's hidden size. */
export const FINGERPRINT_DIMENSIONS = 384;

const CROP_SHARE = 224 / 256;
const MEAN = [0.485, 0.456, 0.406];
const STANDARD_DEVIATION = [0.229, 0.224, 0.225];

/** The centred square the model sees: the shorter side's middle 224/256, as resize-then-crop takes it. */
export function centreSquare({ width, height }: Size) {
  const side = Math.max(1, Math.round(Math.min(width, height) * CROP_SHARE));
  return {
    x: Math.floor((width - side) / 2),
    y: Math.floor((height - side) / 2),
    side,
  };
}

/** RGBA pixels, already composited on the backdrop, as the model's 1×3×N×N input: channel-first, ImageNet-normalised. */
export function toFingerprintInput(
  rgba: ArrayLike<number>,
): Float32Array<ArrayBuffer> {
  const pixels = rgba.length / 4;
  return Float32Array.from({ length: pixels * 3 }, (_, index) => {
    const channel = Math.floor(index / pixels);
    const pixel = index % pixels;
    return (
      (rgba[pixel * 4 + channel] / 255 - MEAN[channel]) /
      STANDARD_DEVIATION[channel]
    );
  });
}

/** The [CLS] token (the first row of last_hidden_state), scaled to unit length so cosine distance compares directions only. */
export function fingerprintOf(hiddenState: ArrayLike<number>): Float32Array {
  if (hiddenState.length < FINGERPRINT_DIMENSIONS) {
    throw new Error(
      `The fingerprint model returned ${hiddenState.length} values, not ${FINGERPRINT_DIMENSIONS}`,
    );
  }
  const token = Float32Array.from(
    { length: FINGERPRINT_DIMENSIONS },
    (_, index) => hiddenState[index],
  );
  const length = Math.hypot(...token);
  if (!Number.isFinite(length) || length === 0) {
    throw new Error('The fingerprint model returned no usable fingerprint');
  }
  return token.map((value) => value / length);
}

/** pgvector's text form, at the half precision `halfvec` keeps anyway, so the request carries no digits it would drop. */
export function toVectorText(fingerprint: ArrayLike<number>): string {
  return `[${Array.from(fingerprint, (value) => Number(value.toPrecision(4))).join(',')}]`;
}
