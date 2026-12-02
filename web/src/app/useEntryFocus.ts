'use client';

import { useCallback, useState } from 'react';
import type { OpenEntry } from './components/Lookup/LookupResults';

type EntryFocus = { query: string; visit: number };

/** A lookup's "Open": the entry's collection, searched for its title, in a list mounted afresh even for the open collection. */
export function useEntryFocus(selectCategory: (id: string | null) => void) {
  const [focus, setFocus] = useState<EntryFocus>({ query: '', visit: 0 });

  const openEntry = useCallback(
    (target: OpenEntry) => {
      setFocus((previous) => ({
        query: target.title,
        visit: previous.visit + 1,
      }));
      selectCategory(target.categoryId);
    },
    [selectCategory],
  );

  // Picking a collection by hand starts it unsearched, as before.
  const selectByHand = useCallback(
    (id: string | null) => {
      setFocus((previous) => ({ ...previous, query: '' }));
      selectCategory(id);
    },
    [selectCategory],
  );

  return { focus, openEntry, selectByHand };
}
