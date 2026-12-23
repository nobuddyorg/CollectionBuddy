import type { Box, Size } from './cutoutImage';
import { fillEach } from './fillEach';

/** DINOv2's input side: the export's preprocessor_config.json crops 224 from a shortest edge of 256. */
export const FINGERPRINT_INPUT = 224;

/** Values in one fingerprint: DINOv2 ViT-S/14's hidden size. */
export const FINGERPRINT_DIMENSIONS = 384;

const CROP_SHARE = 224 / 256;
const MEAN = [0.485, 0.456, 0.406];
const STANDARD_DEVIATION = [0.229, 0.224, 0.225];

/** One look at a photo: turned clockwise, and its centre cropped to a share of the shorter side; `{}` is the look every stored fingerprint takes. */
export type PhotoView = { quarterTurns?: number; cropShare?: number };

type Square = { x: number; y: number; side: number };

/** The centred square the model sees: the shorter side's middle 224/256, as resize-then-crop takes it. */
export function centreSquare(
  { width, height }: Size,
  cropShare = CROP_SHARE,
): Square {
  const side = Math.max(1, Math.round(Math.min(width, height) * cropShare));
  return {
    x: Math.floor((width - side) / 2),
    y: Math.floor((height - side) / 2),
    side,
  };
}

/** The square on the longer side of a cut-out's outline, centred on it, so past the photo's edge where it must; `bounds` was read off a small `copy`. */
export function outlineSquare({
  bounds,
  copy,
  photo,
}: {
  bounds: Box;
  copy: Size;
  photo: Size;
}): Square {
  const across = photo.width / copy.width;
  const down = photo.height / copy.height;
  const width = bounds.width * across;
  const height = bounds.height * down;
  const side = Math.max(width, height);
  return {
    x: bounds.x * across + (width - side) / 2,
    y: bounds.y * down + (height - side) / 2,
    side,
  };
}

/** The box of the photo inside `square`, and where it lands on a canvas `input` wide that shows the square whole. */
export function squareOnInput({
  square,
  photo,
  input,
}: {
  square: Square;
  photo: Size;
  input: number;
}): { box: Box; to: Box } {
  const x = Math.max(0, square.x);
  const y = Math.max(0, square.y);
  const width = Math.min(photo.width, square.x + square.side) - x;
  const height = Math.min(photo.height, square.y + square.side) - y;
  // Multiplied first: a square inside the photo then lands on exactly the whole canvas.
  const scaled = (length: number) => (length * input) / square.side;
  return {
    box: { x, y, width, height },
    to: {
      x: scaled(x - square.x),
      y: scaled(y - square.y),
      width: scaled(width),
      height: scaled(height),
    },
  };
}

/** RGBA pixels, already composited on the backdrop, as the model's 1×3×N×N input: channel-first, ImageNet-normalised. */
export function toFingerprintInput(
  rgba: ArrayLike<number>,
): Float32Array<ArrayBuffer> {
  const pixels = rgba.length / 4;
  return fillEach(new Float32Array(pixels * 3), (index) => {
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
