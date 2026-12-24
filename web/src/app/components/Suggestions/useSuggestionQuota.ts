'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  readSuggestionsLeft,
  type QuotaOwner,
} from '../../data/suggestionsLeft';
import { readTabValue, writeTabValue } from '../../lib/browserStorage';
import { useRequestSequence } from '../../lib/useRequestSequence';
import {
  nextUtcMidnight,
  quotaOf,
  unlessKnownSpent,
  type SuggestionQuota,
} from './suggestionQuota';

/** Until when this tab knows everyone's share to be spent: Cloudflare can end the day before the database's count does. */
const EVERYONE_SPENT_KEY = 'suggestionsSpentUntil';

// This device's clock may run ahead of the server's, which decides what day it is.
const NEW_DAY_MARGIN_MS = 5_000;

const LOADING: SuggestionQuota = { kind: 'loading' };

async function readQuota(): Promise<SuggestionQuota> {
  const startsAgain = nextUtcMidnight(Date.now());
  if (readTabValue(EVERYONE_SPENT_KEY) === String(startsAgain)) {
    return { kind: 'spent', owner: 'everyone', startsAgain };
  }
  const { data, error } = await readSuggestionsLeft();
  if (data === null) {
    console.error('reading the suggestions left today failed', error);
    return { kind: 'unknown', startsAgain };
  }
  return quotaOf(data, startsAgain);
}

/** Today's quota for photo suggestions while they are on; nothing is asked while they are off. */
export function useSuggestionQuota(enabled: boolean) {
  const [quota, setQuota] = useState(LOADING);
  const known = useRef(LOADING);
  const { next, isCurrent } = useRequestSequence();

  const learn = useCallback((current: SuggestionQuota) => {
    known.current = current;
    setQuota(current);
  }, []);

  const refresh = useCallback(async () => {
    const stamp = next();
    const current = unlessKnownSpent(await readQuota(), known.current);
    if (isCurrent(stamp)) learn(current);
    return current;
  }, [next, isCurrent, learn]);

  /** Takes the server's word that a request made at `askedAt` found `owner`'s day used up. */
  const markSpent = (owner: QuotaOwner, askedAt: number) => {
    const startsAgain = nextUtcMidnight(askedAt);
    if (owner === 'everyone') {
      writeTabValue(EVERYONE_SPENT_KEY, String(startsAgain));
    }
    // Drops a count still on its way, which this overrules.
    next();
    learn({ kind: 'spent', owner, startsAgain });
  };

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  useEffect(() => {
    if (!enabled || quota.kind === 'loading') return;
    const { startsAgain } = quota;
    const refreshOnNewDay = () => {
      if (Date.now() >= startsAgain) void refresh();
    };
    const timer = setTimeout(
      refreshOnNewDay,
      startsAgain - Date.now() + NEW_DAY_MARGIN_MS,
    );
    // A sleeping phone holds timers back, so waking looks at the clock too.
    document.addEventListener('visibilitychange', refreshOnNewDay);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refreshOnNewDay);
    };
  }, [enabled, quota, refresh]);

  return { quota, refresh, markSpent };
}

export type QuotaControl = ReturnType<typeof useSuggestionQuota>;
