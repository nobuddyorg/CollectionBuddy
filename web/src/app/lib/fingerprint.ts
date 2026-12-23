import { modelFileUrl } from './env';
import type { FingerprintReply, FingerprintRequest } from './fingerprintJob';
import type { PhotoView } from './fingerprintTensor';
import { FINGERPRINT_MODEL_CACHE, isModelCached } from './modelCache';

// Renamed with the model: a new file name is what retires the copy browsers cached (modelCache.ts).
const MODEL_FILE = 'dinov2-small-int8.onnx';

/** The `image_embeddings.model` this build writes and compares; only fingerprints of one model are comparable. */
export const FINGERPRINT_MODEL = 'dinov2-small-int8';

export type DownloadProgress = { loaded: number; total: number };

type Options = {
  onProgress?: (progress: DownloadProgress) => void;
  signal?: AbortSignal;
};

/** Where the fingerprint model is served from: the folder every model shares (env.ts). */
export function fingerprintModelUrl(): string {
  return modelFileUrl(MODEL_FILE, document.baseURI);
}

type Final = Exclude<FingerprintReply, { kind: 'progress' }>;

/** A photo worker that keeps the model open across requests until closed; requests run one at a time. */
export function openFingerprinter({ onProgress, signal }: Options = {}) {
  // Turbopack passes a worker's chunks in its URL fragment, which Chrome reuses across workers of one bootstrap, so every photo job shares one entry.
  const worker = new Worker(new URL('./photo.worker.ts', import.meta.url), {
    type: 'module',
  });
  let queue: Promise<unknown> = Promise.resolve();
  let brokenBy: Error | undefined;
  let failCurrent: ((error: Error) => void) | undefined;
  // Heard from the start: a script that cannot load errors once, maybe before the first request, and answers nothing after.
  worker.onerror = (event) => {
    brokenBy = new Error(event.message);
    failCurrent?.(brokenBy);
  };

  const ask = (request: FingerprintRequest) =>
    new Promise<Final>((resolve, reject) => {
      signal?.throwIfAborted();
      if (brokenBy) throw brokenBy;
      const abort = () => {
        worker.terminate();
        const reason: unknown = signal!.reason;
        reject(reason instanceof Error ? reason : new Error(String(reason)));
      };
      signal?.addEventListener('abort', abort);
      worker.onmessage = ({ data }: MessageEvent<FingerprintReply>) => {
        if (data.kind === 'progress') {
          onProgress?.({ loaded: data.loaded, total: data.total });
          return;
        }
        signal?.removeEventListener('abort', abort);
        resolve(data);
      };
      failCurrent = (error) => {
        signal?.removeEventListener('abort', abort);
        reject(error);
      };
      worker.postMessage(request);
    });

  const inTurn = (request: FingerprintRequest) => {
    const answer = queue.then(() => ask(request));
    queue = answer.catch(() => undefined);
    return answer;
  };

  return {
    /** The photograph's fingerprint, a unit vector, worked out on this device: the photo never leaves it. */
    async fingerprint(file: Blob, view: PhotoView = {}): Promise<Float32Array> {
      const reply = await inTurn({
        kind: 'fingerprint',
        file,
        modelUrl: fingerprintModelUrl(),
        view,
      });
      if (reply.kind === 'fingerprint') return reply.fingerprint;
      throw failure(reply);
    },
    /** Downloads and opens the model ahead of the first photograph. */
    async preload(): Promise<void> {
      const reply = await inTurn({
        kind: 'preload-fingerprint',
        modelUrl: fingerprintModelUrl(),
      });
      if (reply.kind !== 'fingerprint-preloaded') throw failure(reply);
    },
    close: () => worker.terminate(),
  };
}

function failure(reply: Final): Error {
  if (reply.kind === 'failed') return new Error(reply.message);
  return new Error(
    `Unexpected reply from the fingerprint worker: ${reply.kind}`,
  );
}

/** Downloads and caches the model ahead of the first lookup; only ever on the person's request. */
export async function preloadFingerprintModel(
  options: Options = {},
): Promise<void> {
  const fingerprinter = openFingerprinter(options);
  try {
    await fingerprinter.preload();
  } finally {
    fingerprinter.close();
  }
}

/** Whether this browser already cached the model, from a preload or an earlier lookup. */
export function isFingerprintModelCached(): Promise<boolean> {
  return isModelCached({
    url: fingerprintModelUrl(),
    cache: FINGERPRINT_MODEL_CACHE,
  });
}
