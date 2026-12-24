import { describe, expect, it } from 'vitest';

import { mebibytes } from './mebibytes';

const MIB = 1024 * 1024;

describe('mebibytes', () => {
  it.each([
    [0, 0],
    [1, 0.1],
    [40_000, 0.1],
    [1.5 * MIB, 1.5],
    [1.5 * MIB + 1, 1.6],
    [128 * MIB, 128],
    [511.5 * MIB, 511.5],
    [512 * MIB, 512],
  ])('reads %d bytes as %d MiB', (bytes, expected) => {
    expect(mebibytes(bytes)).toBe(expected);
  });
});
