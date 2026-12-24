'use client';

import { useSyncExternalStore } from 'react';

import {
  readStoredValue,
  removeStoredValue,
  writeStoredValue,
} from '../../lib/browserStorage';
import { storageOwner } from '../../userDataKeys';

// localStorage fires `storage` only in other tabs, so a same-tab change needs its own event.
const CHANGE_EVENT = 'collectionbuddy:photo-suggestions';

/** Names the account: it sends photos away, so another account on this device has to ask for it itself. */
export const suggestionStorageKey = (userId: string) =>
  `photoSuggestions.${userId}`;

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** Off unless the account signed in here opted in on this browser. */
function readSuggestionsEnabled(): boolean {
  const userId = storageOwner();
  if (userId === null) return false;
  return readStoredValue(suggestionStorageKey(userId)) === 'on';
}

/** Leaves nothing of the account's choice in this browser. */
export function forgetSuggestionPreference(userId: string): void {
  removeStoredValue(suggestionStorageKey(userId));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function setSuggestionsEnabled(enabled: boolean): void {
  const userId = storageOwner();
  if (userId === null) return;
  if (!enabled) {
    forgetSuggestionPreference(userId);
    return;
  }
  writeStoredValue(suggestionStorageKey(userId), 'on');
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Whether a photo may be sent for suggestions when the person presses Suggest; off by default, per account and device. */
export function useSuggestionPreference() {
  const enabled = useSyncExternalStore(
    subscribe,
    readSuggestionsEnabled,
    () => false,
  );
  return { enabled, setEnabled: setSuggestionsEnabled };
}
