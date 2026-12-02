import { describe, expect, it } from 'vitest';

import {
  centreSquare,
  FINGERPRINT_DIMENSIONS,
  fingerprintOf,
  toFingerprintInput,
  toVectorText,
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

  it('keeps at least one pixel of a photo too small to crop', () => {
    expect(centreSquare({ width: 1, height: 1 })).toEqual({
      x: 0,
      y: 0,
      side: 1,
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

describe('toVectorText', () => {
  it('writes pgvector’s bracketed form, at four significant digits', () => {
    expect(toVectorText([0.123456, -0.0009876543, 1])).toBe(
      '[0.1235,-0.0009877,1]',
    );
  });
});
