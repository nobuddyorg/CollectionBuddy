import { fillEach } from './fillEach';

/** Brightness, contrast and saturation, each in percent of the photo as it is: 100 changes nothing. */
export type Adjustment = {
  brightness: number;
  contrast: number;
  saturation: number;
};

export type AdjustmentProperty = keyof Adjustment;

export const UNADJUSTED: Adjustment = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
};

/** Each slider's reach, in percent. */
export const ADJUSTMENT_RANGE: Record<
  AdjustmentProperty,
  { min: number; max: number }
> = {
  brightness: { min: 50, max: 150 },
  contrast: { min: 50, max: 150 },
  saturation: { min: 0, max: 200 },
};

/** Whether saving would store the same photo again. */
export function isUnadjusted(adjustment: Adjustment): boolean {
  return (
    adjustment.brightness === UNADJUSTED.brightness &&
    adjustment.contrast === UNADJUSTED.contrast &&
    adjustment.saturation === UNADJUSTED.saturation
  );
}

/** `adjustment` with `property` set to `value`, held inside its slider's reach. */
export function withAdjusted(
  adjustment: Adjustment,
  { property, value }: { property: AdjustmentProperty; value: number },
): Adjustment {
  const { min, max } = ADJUSTMENT_RANGE[property];
  return { ...adjustment, [property]: Math.min(Math.max(value, min), max) };
}

/** The live preview: the CSS filter functions `adjustPixels` bakes, in the same order. */
export function cssFilterOf({
  brightness,
  contrast,
  saturation,
}: Adjustment): string {
  return `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
}

const clampToByte = (value: number) => Math.min(Math.max(value, 0), 255);

/** Brightness, then contrast, per channel value: the Filter Effects spec's linear transfers, clamped after each. */
function toneCurve(brightness: number, contrast: number): Float64Array {
  return Float64Array.from({ length: 256 }, (_, value) => {
    const brightened = clampToByte(value * brightness);
    return clampToByte(contrast * (brightened - 127.5) + 127.5);
  });
}

/** The Filter Effects spec's saturate() matrix, row by row, for `amount` (1 changes nothing). */
function saturationMatrix(amount: number): number[][] {
  const [red, green, blue] = [0.213, 0.715, 0.072];
  return [
    [red + (1 - red) * amount, green - green * amount, blue - blue * amount],
    [red - red * amount, green + (1 - green) * amount, blue - blue * amount],
    [red - red * amount, green - green * amount, blue + (1 - blue) * amount],
  ];
}

/** RGBA `pixels` adjusted as `cssFilterOf()` previews them, in sRGB on unpremultiplied colour; alpha untouched. */
export function adjustPixels(
  pixels: Uint8ClampedArray,
  adjustment: Adjustment,
): Uint8ClampedArray<ArrayBuffer> {
  const curve = toneCurve(
    adjustment.brightness / 100,
    adjustment.contrast / 100,
  );
  const matrix = saturationMatrix(adjustment.saturation / 100);
  return fillEach(new Uint8ClampedArray(pixels.length), (index) => {
    const channel = index % 4;
    if (channel === 3) return pixels[index];
    const pixel = index - channel;
    const weights = matrix[channel];
    return (
      weights[0] * curve[pixels[pixel]] +
      weights[1] * curve[pixels[pixel + 1]] +
      weights[2] * curve[pixels[pixel + 2]]
    );
  });
}
