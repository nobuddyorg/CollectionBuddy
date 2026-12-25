import { useSyncExternalStore } from 'react';
import { isModelCached } from '../../lib/modelCache';
import { segmentationModel } from '../../lib/modelFiles';
import { loadBackgroundRemoval } from './load';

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
const CHANGE_EVENT = 'collectionbuddy:segmentation-model';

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

/** Downloads the model into this browser's cache ahead of the first cut-out; never started but by the person. */
export async function preloadModel(): Promise<void> {
  if (isUnderWayOrReady()) return;
  publish({ status: 'downloading', loaded: 0, total: 0 });
  try {
    const { preloadSegmentationModel } = await loadBackgroundRemoval();
    await preloadSegmentationModel({
      onProgress: (progress) => {
        if (progress.stage === 'download') {
          const { loaded, total } = progress;
          publish({ status: 'downloading', loaded, total });
        }
      },
    });
    publish({ status: 'ready' });
  } catch (error: unknown) {
    console.error('Segmentation model download failed', error);
    publish({ status: 'failed' });
  }
}

async function isCached(): Promise<boolean> {
  try {
    return await isModelCached(segmentationModel());
  } catch (error: unknown) {
    console.error('Could not check for a cached segmentation model', error);
    return false;
  }
}

/** Ready without a download when the model is already cached; part of the page, as a release deletes an open page's lazy chunks. */
export async function detectCachedModel(): Promise<void> {
  if (isUnderWayOrReady()) return;
  const cached = await isCached();
  if (isUnderWayOrReady()) return;
  if (cached) publish({ status: 'ready' });
  else if (state.status === 'checking') publish({ status: 'idle' });
}

export function usePreloadState(): PreloadState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => CHECKING,
  );
}
