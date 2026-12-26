'use client';

import { useSyncExternalStore } from 'react';

import type { CategorySummary, PairLayout } from '../../data/categories';
import { readStoredValue, writeStoredValue } from '../../lib/browserStorage';

export const PAIR_LAYOUTS: readonly PairLayout[] = [
  'square',
  'portrait',
  'whole',
];

// Belongs to the device, like the theme: a phone shows one column where a desktop shows three.
export const PAIR_LAYOUTS_STORAGE_KEY = 'pairLayouts';

// localStorage fires `storage` only in other tabs, so a same-tab change needs its own event.
const CHANGE_EVENT = 'collectionbuddy:pair-layouts';

const isPairLayout = (value: unknown): value is PairLayout =>
  PAIR_LAYOUTS.some((layout) => layout === value);

/** The layout chosen per category id; whatever is stored but is none is left out. */
export function parsePairLayouts(
  stored: string | null,
): ReadonlyMap<string, PairLayout> {
  if (stored === null) return new Map();
  try {
    const parsed: unknown = JSON.parse(stored);
    return new Map(
      Object.entries(parsed ?? {}).filter(
        (entry): entry is [string, PairLayout] => isPairLayout(entry[1]),
      ),
    );
  } catch {
    return new Map();
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

const readStoredLayouts = () => readStoredValue(PAIR_LAYOUTS_STORAGE_KEY);

function choosePairLayout(categoryId: string, layout: PairLayout): void {
  const layouts = new Map(parsePairLayouts(readStoredLayouts()));
  layouts.set(categoryId, layout);
  writeStoredValue(
    PAIR_LAYOUTS_STORAGE_KEY,
    JSON.stringify(Object.fromEntries(layouts)),
  );
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** How this device shows a category's cards of two photos: its own choice, else the one the category came with. */
export function usePairLayouts() {
  const layouts = parsePairLayouts(
    useSyncExternalStore(subscribe, readStoredLayouts, () => null),
  );
  const pairLayoutOf = (
    category: Pick<CategorySummary, 'id' | 'pair_layout'>,
  ): PairLayout => layouts.get(category.id) ?? category.pair_layout;
  return { pairLayoutOf, choosePairLayout };
}
