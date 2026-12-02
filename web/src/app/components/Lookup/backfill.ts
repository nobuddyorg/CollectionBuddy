import { chunk } from '../../lib/chunk';
import { runPool } from '../../lib/pool';
import type {
  FingerprintRow,
  UnindexedPhotograph,
} from '../../data/fingerprints';

/** Fingerprints stored per request: few enough that a cancel loses little, many enough to stay set-based. */
export const BACKFILL_BATCH_SIZE = 25;

// Downloads overlap the model's work; the model itself runs one photograph at a time.
const DOWNLOAD_CONCURRENCY = 4;

export type BackfillProgress = {
  indexed: number;
  failed: number;
  total: number;
};

export type BackfillSteps = {
  /** The stored photograph's bytes. */
  download: (path: string) => Promise<Blob>;
  /** Its fingerprint, as pgvector's text form. */
  fingerprint: (photo: Blob) => Promise<string>;
  /** Stores one batch's fingerprints in one request; a failure ends the backfill. */
  store: (rows: FingerprintRow[]) => Promise<void>;
};

/** The thumbnail where there is one: the model sees 224 px, so the full size would only cost bytes. */
export const backfillSource = (photograph: UnindexedPhotograph) =>
  photograph.path_thumb ?? photograph.path_full;

/**
 * Fingerprints every listed photograph, a batch at a time; one that will not download or decode is counted and skipped.
 * Resuming needs no state of its own: what is unindexed is listed afresh.
 */
export async function indexPhotographs(
  job: {
    photographs: UnindexedPhotograph[];
    model: string;
    signal: AbortSignal;
    onProgress: (progress: BackfillProgress) => void;
  },
  steps: BackfillSteps,
): Promise<BackfillProgress> {
  const progress = { indexed: 0, failed: 0, total: job.photographs.length };
  job.onProgress({ ...progress });
  for (const batch of chunk(job.photographs, BACKFILL_BATCH_SIZE)) {
    job.signal.throwIfAborted();
    const rows: FingerprintRow[] = [];
    await runPool({
      items: batch,
      concurrency: DOWNLOAD_CONCURRENCY,
      worker: async (photograph) => {
        job.signal.throwIfAborted();
        try {
          const photo = await steps.download(backfillSource(photograph));
          rows.push({
            imageId: photograph.image_id,
            model: job.model,
            embedding: await steps.fingerprint(photo),
          });
        } catch (error: unknown) {
          job.signal.throwIfAborted();
          console.warn('A photograph could not be indexed', error);
          progress.failed += 1;
          job.onProgress({ ...progress });
        }
      },
    });
    job.signal.throwIfAborted();
    if (rows.length > 0) await steps.store(rows);
    progress.indexed += rows.length;
    job.onProgress({ ...progress });
  }
  return progress;
}
