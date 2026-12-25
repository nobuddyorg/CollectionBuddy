import { useSyncExternalStore } from 'react';
import { isModelCached } from '../../lib/modelCache';
import { fingerprintModel } from '../../lib/modelFiles';
import { loadLookupRuntime } from './load';

export type PreloadState =
  | { status: 'checking' }
  | { status: 'idle' }
  | { status: 'downloading'; loaded: number; total: number }
  | { status: 'ready' }
  | { status: 'failed' };

// Page memory forgets a download on every reload, so nothing is offered before the cache has been looked at.
const CHECKING: PreloadState = { status: 'checking' };

// Module state, not a component's: the download outlives the menu that started it closing.
let state: PreloadState = CHECKING;
const CHANGE_EVENT = 'collectionbuddy:fingerprint-model';

function publish(next: PreloadState): void {
  state = next;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

function isUnderWayOrReady(): boolean {
  return state.status === 'downloading' || state.status === 'ready';
}

/** Downloads the lookup's model into this browser's cache ahead of the first lookup; never started but by the person. */
export async function preloadLookupModel(): Promise<void> {
  if (isUnderWayOrReady()) return;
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

async function isCached(): Promise<boolean> {
  try {
    return await isModelCached(fingerprintModel());
  } catch (error: unknown) {
    console.error('Could not check for a cached fingerprint model', error);
    return false;
  }
}

/** Ready without a download when the model is already cached; part of the page, as a release deletes an open page's lazy chunks. */
export async function detectCachedLookupModel(): Promise<void> {
  if (isUnderWayOrReady()) return;
  const cached = await isCached();
  if (isUnderWayOrReady()) return;
  if (cached) publish({ status: 'ready' });
  else if (state.status === 'checking') publish({ status: 'idle' });
}

/** A lookup or backfill downloaded the model, so the menu need not offer it again. */
export function markLookupModelReady(): void {
  if (state.status !== 'ready') publish({ status: 'ready' });
}

export function useLookupModelState(): PreloadState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => CHECKING,
  );
}
