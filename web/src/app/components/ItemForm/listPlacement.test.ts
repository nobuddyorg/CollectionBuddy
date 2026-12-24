import { describe, expect, it } from 'vitest';

import { listPlacement } from './listPlacement';

const view = { top: 100, bottom: 500 };
const at = (top: number) => ({ top, bottom: top + 40 });

describe('listPlacement', () => {
  it.each([
    ['below while it fits there exactly', at(300), 152, 'below', 152],
    ['above once it does not', at(300), 152.5, 'above', 192],
    [
      'below, though too low, while that side has as much',
      at(280),
      240,
      'below',
      172,
    ],
    ['above with only a little more there', at(281), 240, 'above', 173],
    [
      'above a field that reaches past the lower edge',
      at(480),
      0,
      'above',
      372,
    ],
  ] as const)('opens %s', (_, field, wanted, side, room) => {
    expect(listPlacement({ field, view, wanted })).toEqual({ side, room });
  });

  it.each([
    ['below', { top: 90, bottom: 510 }],
    ['above', { top: 99, bottom: 520 }],
  ])(
    'has no room, rather than less than none, %s a field larger than the view',
    (side, field) => {
      expect(listPlacement({ field, view, wanted: 10 })).toEqual({
        side,
        room: 0,
      });
    },
  );
});
