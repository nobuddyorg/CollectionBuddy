import { describe, expect, it } from 'vitest';

import {
  clockTime,
  nextUtcMidnight,
  quotaOf,
  unlessKnownSpent,
  type SuggestionQuota,
} from './suggestionQuota';

const at = (time: string) => Date.parse(time);
const MIDNIGHT = at('2026-12-25T00:00:00Z');

describe('nextUtcMidnight', () => {
  it.each([
    ['2026-12-24T00:00:00.001Z', '2026-12-25T00:00:00Z'],
    ['2026-12-24T23:59:59.999Z', '2026-12-25T00:00:00Z'],
    ['2026-12-25T00:00:00Z', '2026-12-26T00:00:00Z'],
    ['2026-12-31T12:00:00Z', '2027-01-01T00:00:00Z'],
    // The hour a clock change skips or repeats is no part of a UTC day.
    ['2026-03-28T23:30:00Z', '2026-03-29T00:00:00Z'],
    // Already the 25th in Berlin, still the 24th in UTC.
    ['2026-12-25T00:30:00+01:00', '2026-12-25T00:00:00Z'],
  ])('after %s is %s', (now, midnight) => {
    expect(nextUtcMidnight(at(now))).toBe(at(midnight));
  });
});

describe('quotaOf', () => {
  it.each([
    [{ account: 87, everyone: 412 }, 'account', 87],
    [{ account: 87, everyone: 12 }, 'everyone', 12],
    [{ account: 50, everyone: 50 }, 'account', 50],
    [{ account: 1, everyone: 600 }, 'account', 1],
  ] as const)('of %o offers the smaller count', (left, owner, count) => {
    expect(quotaOf(left, MIDNIGHT)).toEqual({
      kind: 'left',
      owner,
      count,
      startsAgain: MIDNIGHT,
    });
  });

  it.each([
    [{ account: 0, everyone: 412 }, 'account'],
    [{ account: 87, everyone: 0 }, 'everyone'],
    [{ account: 0, everyone: 0 }, 'account'],
  ] as const)('of %o is spent', (left, owner) => {
    expect(quotaOf(left, MIDNIGHT)).toEqual({
      kind: 'spent',
      owner,
      startsAgain: MIDNIGHT,
    });
  });
});

describe('unlessKnownSpent', () => {
  const unknown: SuggestionQuota = { kind: 'unknown', startsAgain: MIDNIGHT };
  const spent: SuggestionQuota = {
    kind: 'spent',
    owner: 'account',
    startsAgain: MIDNIGHT,
  };
  const left: SuggestionQuota = {
    kind: 'left',
    owner: 'account',
    count: 1,
    startsAgain: MIDNIGHT,
  };

  it('keeps a day known to be used up when the next read of it fails', () => {
    expect(unlessKnownSpent(unknown, spent)).toBe(spent);
  });

  it.each([
    ['a count that was read', left, spent],
    ['a failed read after a count, which may be old', unknown, left],
    ['a failed read with nothing known', unknown, { kind: 'loading' }],
    [
      'a failed read of the next day',
      { ...unknown, startsAgain: MIDNIGHT + 1 },
      spent,
    ],
  ] as const)('goes by %s', (_, read, known) => {
    expect(unlessKnownSpent(read, known)).toBe(read);
  });
});

describe('clockTime', () => {
  const twoDigits = (value: number) => String(value).padStart(2, '0');
  const local = new Date(MIDNIGHT);

  it('is the hour and minute on this device’s clock, as the locale writes them', () => {
    expect(clockTime(MIDNIGHT, 'de-DE')).toBe(
      `${twoDigits(local.getHours())}:${twoDigits(local.getMinutes())}`,
    );
    expect(clockTime(MIDNIGHT, 'en-US')).toMatch(/^\d{1,2}:\d{2}\s[AP]M$/);
  });
});
