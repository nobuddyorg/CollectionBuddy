import { useSyncExternalStore } from 'react';

const NOTHING_HIDDEN: ReadonlySet<string> = new Set();

// Module-level so it outlives ItemList (keyed by collection), as the toasts that undo or commit these deletes do.
let hiddenIds = NOTHING_HIDDEN;
const CHANGE_EVENT = 'collectionbuddy:pending-deletes';

function publish(next: ReadonlySet<string>): void {
  hiddenIds = next;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

/** The entries and photos deleted in this tab, by id: kept after the commit too, since a read in flight may still carry the row. */
export function readHiddenIds(): ReadonlySet<string> {
  return hiddenIds;
}

export function hideDeleted(id: string): void {
  publish(new Set([...hiddenIds, id]));
}

/** For an Undo, or a delete that failed: wherever the row is listed now, it shows again. */
export function showAgain(id: string): void {
  publish(new Set([...hiddenIds].filter((hidden) => hidden !== id)));
}

export function clearPendingDeletes(): void {
  publish(NOTHING_HIDDEN);
}

/** The same array where nothing is hidden, so ItemCard's memo holds. */
export function withoutHidden<Row extends { id: string }>(
  rows: Row[],
  hidden: ReadonlySet<string>,
): Row[] {
  const shown = rows.filter((row) => !hidden.has(row.id));
  return shown.length === rows.length ? rows : shown;
}

export function useHiddenIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, readHiddenIds, () => NOTHING_HIDDEN);
}
