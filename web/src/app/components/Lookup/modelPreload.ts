import { useSyncExternalStore } from 'react';
import { loadLookupRuntime } from './load';

export type PreloadState =
  | { status: 'idle' }
  | { status: 'downloading'; loaded: number; total: number }
  | { status: 'ready' }
  | { status: 'failed' };

const IDLE: PreloadState = { status: 'idle' };

// Module state, not a component's: the download outlives the menu that started it closing.
let state: PreloadState = IDLE;
const CHANGE_EVENT = 'collectionbuddy:fingerprint-model';

function publish(next: PreloadState): void {
  state = next;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

/** Downloads the lookup's model into this browser's cache ahead of the first lookup; never started but by the person. */
export async function preloadLookupModel(): Promise<void> {
  if (state.status === 'downloading' || state.status === 'ready') return;
  publish({ status: 'downloading', loaded: 0, total: 0 });
  try {
    const { preloadFingerprintModel } = await loadLookupRuntime();
    await preloadFingerprintModel({
      onProgress: ({ loaded, total }) =>
        publish({ status: 'downloading', loaded, total }),
    });
    publish({ status: 'ready' });
  } catch (error: unknown) {
    console.error('Fingerprint model download failed', error);
    publish({ status: 'failed' });
  }
}

/** Ready without a download when the model is already cached; page memory forgets it on every reload. */
export async function detectCachedLookupModel(): Promise<void> {
  if (state.status === 'downloading' || state.status === 'ready') return;
  try {
    const { isFingerprintModelCached } = await loadLookupRuntime();
    if (await isFingerprintModelCached()) publish({ status: 'ready' });
  } catch (error: unknown) {
    console.error('Could not check for a cached fingerprint model', error);
  }
}

/** A lookup or backfill downloaded the model, so the menu need not offer it again. */
export function markLookupModelReady(): void {
  if (state.status !== 'ready') publish({ status: 'ready' });
}

export function useLookupModelState(): PreloadState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => IDLE,
  );
}
