import { describe, expect, it } from 'vitest';

import { toVectorText } from './vectorText';

describe('toVectorText', () => {
  it('writes pgvector’s bracketed form, at four significant digits', () => {
    expect(toVectorText([0.123456, -0.0009876543, 1])).toBe(
      '[0.1235,-0.0009877,1]',
    );
  });
});
