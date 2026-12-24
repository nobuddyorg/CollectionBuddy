import { describe, expect, it } from 'vitest';

import { mebibytes } from './mebibytes';

const MIB = 1024 * 1024;

describe('mebibytes', () => {
  it.each([
    [0, 0],
    [0.34 * MIB, 0.3],
    [0.35 * MIB, 0.4],
    [9.94 * MIB, 9.9],
    [10 * MIB, 10],
    [10.4 * MIB, 10],
    [120.5 * MIB, 121],
    [512 * MIB, 512],
  ])('reads %d bytes as %d MiB', (bytes, expected) => {
    expect(mebibytes(bytes)).toBe(expected);
  });
});
