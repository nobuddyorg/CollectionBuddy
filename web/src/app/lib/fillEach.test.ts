import { describe, expect, it, vi } from 'vitest';

import { fillEach } from './fillEach';

describe('fillEach', () => {
  it('sets every element from its index and hands back the same array', () => {
    const target = new Uint8Array(4);

    const filled = fillEach(target, (index) => index * 10);

    expect(filled).toBe(target);
    expect(Array.from(filled)).toEqual([0, 10, 20, 30]);
  });

  // A write past a typed array's end is dropped, so the output alone would not show one.
  it('asks for each element once and nothing past the end', () => {
    const valueAt = vi.fn((index: number) => index / 2);

    const filled = fillEach(new Float32Array(3), valueAt);

    expect(Array.from(filled)).toEqual([0, 0.5, 1]);
    expect(valueAt.mock.calls).toEqual([[0], [1], [2]]);
  });

  it('clamps and rounds into a clamped array, as its `from` would', () => {
    expect(
      Array.from(
        fillEach(new Uint8ClampedArray(3), (index) => [-5, 1.5, 300][index]),
      ),
    ).toEqual([0, 2, 255]);
  });
});
