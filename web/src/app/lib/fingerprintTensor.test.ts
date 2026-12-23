import { describe, expect, it } from 'vitest';

import {
  centreSquare,
  FINGERPRINT_DIMENSIONS,
  fingerprintOf,
  outlineSquare,
  squareOnInput,
  toFingerprintInput,
} from './fingerprintTensor';

describe('centreSquare', () => {
  it('takes the middle 224/256 of the shorter side, centred on the longer one', () => {
    expect(centreSquare({ width: 1024, height: 768 })).toEqual({
      x: 176,
      y: 48,
      side: 672,
    });
    expect(centreSquare({ width: 600, height: 800 })).toEqual({
      x: 37,
      y: 137,
      side: 525,
    });
  });

  it('takes the share of the shorter side it is asked for', () => {
    expect(centreSquare({ width: 1000, height: 500 }, 0.6)).toEqual({
      x: 350,
      y: 100,
      side: 300,
    });
  });

  it('keeps at least one pixel of a photo too small to crop', () => {
    expect(centreSquare({ width: 1, height: 1 })).toEqual({
      x: 0,
      y: 0,
      side: 1,
    });
  });
});

describe('outlineSquare', () => {
  // The outline was read off a copy half as wide and a quarter as tall as the photo.
  const sizes = {
    copy: { width: 100, height: 60 },
    photo: { width: 200, height: 240 },
  };

  it('takes a wide outline whole, reaching past it above and below', () => {
    expect(
      outlineSquare({
        bounds: { x: 10, y: 20, width: 80, height: 10 },
        ...sizes,
      }),
    ).toEqual({ x: 20, y: 20, side: 160 });
  });

  it('takes a tall outline whole, reaching past it on both sides', () => {
    expect(
      outlineSquare({
        bounds: { x: 30, y: 10, width: 20, height: 40 },
        ...sizes,
      }),
    ).toEqual({ x: 0, y: 40, side: 160 });
  });
});

describe('squareOnInput', () => {
  const photo = { width: 200, height: 100 };

  it('lands a square inside the photo on exactly the whole canvas', () => {
    expect(
      squareOnInput({ square: { x: 56, y: 6, side: 87 }, photo, input: 224 }),
    ).toEqual({
      box: { x: 56, y: 6, width: 87, height: 87 },
      to: { x: 0, y: 0, width: 224, height: 224 },
    });
  });

  it('leaves the canvas bare above and below a photo wider than its square is tall', () => {
    expect(
      squareOnInput({
        square: { x: 0, y: -50, side: 200 },
        photo,
        input: 50,
      }),
    ).toEqual({
      box: { x: 0, y: 0, width: 200, height: 100 },
      to: { x: 0, y: 12.5, width: 50, height: 25 },
    });
  });

  it('leaves it bare beside an outline near the photo’s edge', () => {
    expect(
      squareOnInput({
        square: { x: -20, y: 10, side: 80 },
        photo,
        input: 40,
      }),
    ).toEqual({
      box: { x: 0, y: 10, width: 60, height: 80 },
      to: { x: 10, y: 0, width: 30, height: 40 },
    });
    expect(
      squareOnInput({
        square: { x: 160, y: 60, side: 80 },
        photo,
        input: 40,
      }),
    ).toEqual({
      box: { x: 160, y: 60, width: 40, height: 40 },
      to: { x: 0, y: 0, width: 20, height: 20 },
    });
  });
});

describe('toFingerprintInput', () => {
  it('lays the pixels out channel-first, each channel normalised by ImageNet’s mean and spread, alpha ignored', () => {
    const rgba = [255, 0, 128, 0, 0, 255, 255, 255];

    const input = Array.from(toFingerprintInput(rgba));

    const expected = [
      (1 - 0.485) / 0.229,
      (0 - 0.485) / 0.229,
      (0 - 0.456) / 0.224,
      (1 - 0.456) / 0.224,
      (128 / 255 - 0.406) / 0.225,
      (1 - 0.406) / 0.225,
    ];
    expect(input).toHaveLength(6);
    input.forEach((value, index) =>
      expect(value).toBeCloseTo(expected[index], 5),
    );
  });
});

describe('fingerprintOf', () => {
  it('takes the first token of the hidden state and scales it to unit length', () => {
    const hiddenState = new Float32Array(FINGERPRINT_DIMENSIONS * 3).fill(9);
    hiddenState.fill(0, 0, FINGERPRINT_DIMENSIONS);
    hiddenState[0] = 3;
    hiddenState[1] = 4;

    const fingerprint = fingerprintOf(hiddenState);

    expect(fingerprint).toHaveLength(FINGERPRINT_DIMENSIONS);
    expect(fingerprint[0]).toBeCloseTo(0.6, 6);
    expect(fingerprint[1]).toBeCloseTo(0.8, 6);
    expect(fingerprint.slice(2).every((value) => value === 0)).toBe(true);
  });

  it('refuses an output too short to hold a fingerprint', () => {
    expect(() => fingerprintOf(new Float32Array(10))).toThrow(
      'The fingerprint model returned 10 values, not 384',
    );
  });

  it('refuses a fingerprint with no direction to compare', () => {
    expect(() =>
      fingerprintOf(new Float32Array(FINGERPRINT_DIMENSIONS)),
    ).toThrow('The fingerprint model returned no usable fingerprint');
    const broken = new Float32Array(FINGERPRINT_DIMENSIONS).fill(1);
    broken[5] = Number.NaN;
    expect(() => fingerprintOf(broken)).toThrow(
      'The fingerprint model returned no usable fingerprint',
    );
  });
});
