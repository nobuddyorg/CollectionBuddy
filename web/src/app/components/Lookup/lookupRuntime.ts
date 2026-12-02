import {
  findSimilarEntries,
  insertFingerprints,
  listUnindexedPhotographs,
  type SimilarEntry,
  type UnindexedPhotograph,
} from '../../data/fingerprints';
import { createSignedUrls, downloadImageObject } from '../../data/images';
import {
  FINGERPRINT_MODEL,
  fingerprintPhoto,
  openFingerprinter,
  type DownloadProgress,
} from '../../lib/fingerprint';
import { toVectorText } from '../../lib/fingerprintTensor';
import { indexPhotographs, type BackfillProgress } from './backfill';
import { lookupResultOf, shownPath, type LookupResult } from './lookupResult';

export {
  isFingerprintModelCached,
  preloadFingerprintModel,
} from '../../lib/fingerprint';

// More than a result shows, so a near-duplicate of another entry cannot crowd the true one out of the cut.
const CANDIDATES = 12;

export type LookupAnswer = {
  result: LookupResult;
  /** Signed thumbnail URLs by path; a path that would not sign is missing and its card shows no photo. */
  photoUrls: Record<string, string>;
};

/** Stores a just-uploaded photograph's fingerprint; throws so the caller can log it. */
export async function indexNewPhotograph(
  imageId: string,
  photo: Blob,
): Promise<void> {
  const fingerprint = await fingerprintPhoto(photo);
  const { error } = await insertFingerprints([
    { imageId, model: FINGERPRINT_MODEL, embedding: toVectorText(fingerprint) },
  ]);
  if (error) throw error;
}

async function signedPhotos(
  entries: SimilarEntry[],
): Promise<Record<string, string>> {
  if (entries.length === 0) return {};
  const { data, error } = await createSignedUrls(entries.map(shownPath));
  if (error) throw error;
  return Object.fromEntries(
    data.flatMap((signed) =>
      signed.path && signed.signedUrl && !signed.error
        ? [[signed.path, signed.signedUrl] as const]
        : [],
    ),
  );
}

/** The entries that look like `photo`: fingerprinted here, compared in the database; the photo itself is never sent. */
export async function lookUp(
  photo: Blob,
  options: {
    onProgress?: (progress: DownloadProgress) => void;
    signal?: AbortSignal;
  },
): Promise<LookupAnswer> {
  const fingerprint = await fingerprintPhoto(photo, options);
  options.signal?.throwIfAborted();
  const { data, error } = await findSimilarEntries({
    embedding: toVectorText(fingerprint),
    model: FINGERPRINT_MODEL,
    count: CANDIDATES,
  });
  if (error) throw error;
  const result = lookupResultOf(data);
  const photoUrls = await signedPhotos(
    result.kind === 'nothing' ? [] : result.matches,
  );
  return { result, photoUrls };
}

/** The caller's photographs that have no fingerprint of the current model yet. */
export async function listUnindexed(): Promise<UnindexedPhotograph[]> {
  const { data, error } = await listUnindexedPhotographs(FINGERPRINT_MODEL);
  if (error !== null) {
    throw new Error('The unindexed photographs could not be listed', {
      cause: error,
    });
  }
  return data;
}

async function download(path: string): Promise<Blob> {
  const { data, error } = await downloadImageObject(path);
  if (error) throw error;
  return data;
}

/** Fingerprints `photographs` in one worker that keeps the model open; cancelling ends the worker. */
export async function indexAll(
  photographs: UnindexedPhotograph[],
  options: {
    signal: AbortSignal;
    onProgress: (progress: BackfillProgress) => void;
    onModelProgress: (progress: DownloadProgress) => void;
  },
): Promise<BackfillProgress> {
  const fingerprinter = openFingerprinter({
    onProgress: options.onModelProgress,
    signal: options.signal,
  });
  try {
    return await indexPhotographs(
      {
        photographs,
        model: FINGERPRINT_MODEL,
        signal: options.signal,
        onProgress: options.onProgress,
      },
      {
        download,
        fingerprint: async (photo) =>
          toVectorText(await fingerprinter.fingerprint(photo)),
        store: async (rows) => {
          const { error } = await insertFingerprints(rows);
          if (error) throw error;
        },
      },
    );
  } finally {
    fingerprinter.close();
  }
}
