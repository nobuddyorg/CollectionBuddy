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
  openFingerprinter,
  type DownloadProgress,
} from '../../lib/fingerprint';
import type { PhotoView } from '../../lib/fingerprintTensor';
import { toVectorText } from '../../lib/vectorText';
import { indexPhotographs, type BackfillProgress } from './backfill';
import {
  lookupResultOf,
  mergeNearest,
  shownPath,
  type LookupResult,
} from './lookupResult';

export { preloadFingerprintModel } from '../../lib/fingerprint';

// More than a result shows, so a near-duplicate of another entry cannot crowd the true one out of the cut.
const CANDIDATES = 12;

// The stored look first; then, for an item small in the photo or lying turned, what the evaluation in design-decisions.md gained most from first.
const VIEWS: PhotoView[] = [
  {},
  { cropShare: 0.6 },
  { quarterTurns: 2 },
  { quarterTurns: 1 },
  { quarterTurns: 3 },
];

export type LookupAnswer = {
  result: LookupResult;
  /** Signed thumbnail URLs by path; a path that would not sign is missing and its card shows no photo. */
  photoUrls: Record<string, string>;
};

type SharedFingerprinter = {
  fingerprinter: ReturnType<typeof openFingerprinter>;
  pending: number;
};

// Uploads do not wait for their indexing, so photographs added together overlap and share one open model.
let shared: SharedFingerprinter | null = null;

function forget(held: SharedFingerprinter) {
  if (shared === held) shared = null;
}

async function fingerprintNew(photo: Blob): Promise<Float32Array> {
  shared ??= { fingerprinter: openFingerprinter(), pending: 0 };
  const held = shared;
  held.pending += 1;
  try {
    return await held.fingerprinter.fingerprint(photo);
  } catch (error: unknown) {
    // Its worker may be broken, so the next photograph opens another.
    forget(held);
    throw error;
  } finally {
    held.pending -= 1;
    if (held.pending === 0) {
      held.fingerprinter.close();
      forget(held);
    }
  }
}

/** Stores a just-uploaded photograph's fingerprint; throws so the caller can log it. */
export async function indexNewPhotograph(
  imageId: string,
  photo: Blob,
): Promise<void> {
  const fingerprint = await fingerprintNew(photo);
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

type LookupOptions = {
  /** An entry left out as if it were not indexed: the one `photo` belongs to. */
  exceptEntryId?: string;
  onProgress?: (progress: DownloadProgress) => void;
  signal?: AbortSignal;
};

async function findNearest(fingerprint: Float32Array): Promise<SimilarEntry[]> {
  const { data, error } = await findSimilarEntries({
    embedding: toVectorText(fingerprint),
    model: FINGERPRINT_MODEL,
    count: CANDIDATES,
  });
  if (error) throw error;
  return data;
}

/** The nearest entries over every view of `photo` it takes: one that finds a strong match, or an empty index, ends the search. */
async function nearestEntries(
  photo: Blob,
  options: LookupOptions,
): Promise<SimilarEntry[]> {
  const fingerprinter = openFingerprinter(options);
  try {
    let nearest: SimilarEntry[] = [];
    for (const view of VIEWS) {
      const fingerprint = await fingerprinter.fingerprint(photo, view);
      options.signal?.throwIfAborted();
      const found = await findNearest(fingerprint);
      nearest = mergeNearest(
        nearest,
        found.filter(({ item_id }) => item_id !== options.exceptEntryId),
      );
      if (nearest.length === 0) break;
      if (lookupResultOf(nearest).kind === 'strong') break;
    }
    return nearest;
  } finally {
    fingerprinter.close();
  }
}

/** The entries that look like `photo`: fingerprinted here, compared in the database; the photo itself is never sent. */
export async function findLookalikes(
  photo: Blob,
  options: LookupOptions,
): Promise<LookupResult> {
  return lookupResultOf(await nearestEntries(photo, options));
}

/** Those entries, with a signed photo for each to show. */
export async function lookUp(
  photo: Blob,
  options: LookupOptions,
): Promise<LookupAnswer> {
  const result = await findLookalikes(photo, options);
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
