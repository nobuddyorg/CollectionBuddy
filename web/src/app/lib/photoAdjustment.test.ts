import { describe, expect, it } from 'vitest';

import {
  ADJUSTMENT_RANGE,
  adjustPixels,
  cssFilterOf,
  isUnadjusted,
  UNADJUSTED,
  withAdjusted,
  type Adjustment,
} from './photoAdjustment';

const adjusted = (pixel: number[], adjustment: Partial<Adjustment>) =>
  Array.from(
    adjustPixels(new Uint8ClampedArray(pixel), {
      ...UNADJUSTED,
      ...adjustment,
    }),
  );

describe('isUnadjusted', () => {
  it('holds for the photo as it is', () => {
    expect(isUnadjusted(UNADJUSTED)).toBe(true);
  });

  it.each<Partial<Adjustment>>([
    { brightness: 101 },
    { contrast: 99 },
    { saturation: 0 },
  ])('fails once one slider moved: %o', (moved) => {
    expect(isUnadjusted({ ...UNADJUSTED, ...moved })).toBe(false);
  });
});

describe('withAdjusted', () => {
  it('sets the one property', () => {
    expect(
      withAdjusted(UNADJUSTED, { property: 'contrast', value: 120 }),
    ).toEqual({ brightness: 100, contrast: 120, saturation: 100 });
  });

  it('reaches from half to one and a half for brightness and contrast, and up to double for saturation', () => {
    expect(ADJUSTMENT_RANGE).toEqual({
      brightness: { min: 50, max: 150 },
      contrast: { min: 50, max: 150 },
      saturation: { min: 0, max: 200 },
    });
  });

  it.each([
    ['brightness', -10, 50],
    ['brightness', 400, 150],
    ['contrast', 0, 50],
    ['contrast', 151, 150],
    ['saturation', -1, 0],
    ['saturation', 201, 200],
  ] as const)(
    'holds %s at %i inside its reach, at %i',
    (property, value, held) => {
      expect(withAdjusted(UNADJUSTED, { property, value })[property]).toBe(
        held,
      );
    },
  );
});

describe('cssFilterOf', () => {
  it('previews brightness, then contrast, then saturation, in percent', () => {
    expect(cssFilterOf({ brightness: 120, contrast: 80, saturation: 0 })).toBe(
      'brightness(120%) contrast(80%) saturate(0%)',
    );
  });
});

describe('adjustPixels', () => {
  it('changes nothing, alpha included, when nothing is adjusted', () => {
    const pixels = [0, 1, 128, 255, 200, 100, 50, 0];
    expect(adjusted(pixels, {})).toEqual(pixels);
  });

  it('leaves the photo it was given untouched', () => {
    const pixels = new Uint8ClampedArray([200, 100, 50, 255]);
    adjustPixels(pixels, { ...UNADJUSTED, brightness: 150 });
    expect(Array.from(pixels)).toEqual([200, 100, 50, 255]);
  });

  it('scales each channel by the brightness, keeping alpha', () => {
    expect(adjusted([100, 200, 10, 7], { brightness: 50 })).toEqual([
      50, 100, 5, 7,
    ]);
  });

  it('spreads channels from the middle grey by the contrast, clamped', () => {
    expect(adjusted([0, 100, 128, 255], { contrast: 150 })).toEqual([
      0, 86, 128, 255,
    ]);
    expect(adjusted([0, 128, 255, 255], { contrast: 50 })).toEqual([
      64, 128, 191, 255,
    ]);
  });

  it('clamps the brightened value before the contrast, as the filter chain does', () => {
    // Unclamped, a red of 300 would land at 214 after the contrast.
    expect(
      adjusted([200, 80, 10, 0], { brightness: 150, contrast: 50 }),
    ).toEqual([191, 124, 71, 0]);
  });

  it('clamps the contrast both ways before the saturation mixes channels', () => {
    // Unclamped, the -63.75 and 318.75 would mix to 87 for red.
    expect(
      adjusted([0, 255, 255, 255], { contrast: 150, saturation: 50 }),
    ).toEqual([100, 228, 228, 255]);
  });

  it('turns a colour grey by its luminance at saturation 0', () => {
    expect(adjusted([200, 100, 50, 255], { saturation: 0 })).toEqual([
      118, 118, 118, 255,
    ]);
  });

  it('moves each channel halfway to grey at saturation 50', () => {
    expect(adjusted([200, 100, 50, 255], { saturation: 50 })).toEqual([
      159, 109, 84, 255,
    ]);
  });

  it('pushes each channel away from grey at saturation 200, clamped, keeping alpha', () => {
    expect(adjusted([200, 100, 50, 128], { saturation: 200 })).toEqual([
      255, 82, 0, 128,
    ]);
  });

  it('applies all three together, pixel by pixel', () => {
    expect(
      adjusted([60, 120, 180, 255, 200, 100, 50, 0], {
        brightness: 120,
        contrast: 110,
        saturation: 130,
      }),
    ).toEqual([46, 149, 252, 255, 255, 112, 26, 0]);
  });
});
