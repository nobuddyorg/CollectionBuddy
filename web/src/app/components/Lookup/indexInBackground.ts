import { loadLookupRuntime } from './load';
import { readLookupEnabled } from './useLookupPreference';

/** Fingerprints a photograph just stored, on a device that opted in; a failure leaves it unindexed and never fails the upload. */
export function indexInBackground(imageId: string, photo: Blob): void {
  if (!readLookupEnabled()) return;
  loadLookupRuntime()
    .then((runtime) => runtime.indexNewPhotograph(imageId, photo))
    .catch((error: unknown) => {
      console.warn('The new photograph was not indexed', error);
    });
}
