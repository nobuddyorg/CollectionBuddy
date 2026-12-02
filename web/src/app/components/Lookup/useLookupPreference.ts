'use client';

import { useSyncExternalStore } from 'react';

// Belongs to the device, like background removal: it stays when another account signs in.
export const LOOKUP_STORAGE_KEY = 'photoLookup';

// localStorage fires `storage` only in other tabs, so a same-tab change needs its own event.
const CHANGE_EVENT = 'collectionbuddy:photo-lookup';

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** Off unless this browser opted in; storage that throws (private mode) keeps it off. */
export function readLookupEnabled(): boolean {
  try {
    return localStorage.getItem(LOOKUP_STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

function setLookupEnabled(enabled: boolean): void {
  if (enabled) localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
  else localStorage.removeItem(LOOKUP_STORAGE_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Whether "Do I already have this?" is offered, and new photos fingerprinted, on this device; off by default. */
export function useLookupPreference() {
  const enabled = useSyncExternalStore(
    subscribe,
    readLookupEnabled,
    () => false,
  );
  return { enabled, setEnabled: setLookupEnabled };
}
