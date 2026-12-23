// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  FINGERPRINT_MODEL,
  fingerprintModelUrl,
  isFingerprintModelCached,
  openFingerprinter,
  preloadFingerprintModel,
} from './fingerprint';
import type { FingerprintReply, FingerprintRequest } from './fingerprintJob';

/** Stands in for the module worker: records what the page asks and answers with whatever the test replies. */
class FakeWorker {
  static created: FakeWorker[] = [];
  onmessage: ((event: MessageEvent<FingerprintReply>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  requests: FingerprintRequest[] = [];
  terminate = vi.fn();

  constructor(
    readonly url: URL,
    readonly options: WorkerOptions,
  ) {
    FakeWorker.created.push(this);
  }

  postMessage(request: FingerprintRequest) {
    this.requests.push(request);
  }

  reply(data: FingerprintReply) {
    this.onmessage!(new MessageEvent('message', { data }));
  }

  fail(message: string) {
    this.onerror!(new ErrorEvent('error', { message }));
  }
}

const lastWorker = () => FakeWorker.created.at(-1)!;
/** Lets a request queued behind an earlier one reach the worker. */
const settle = () => new Promise((resolve) => setTimeout(resolve));
const photo = new Blob(['jpeg'], { type: 'image/jpeg' });
const vector = new Float32Array([0.6, 0.8]);

beforeEach(() => {
  FakeWorker.created = [];
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('fingerprintModelUrl', () => {
  it("serves the model from the site's own models folder, under its base path", () => {
    vi.stubEnv('NEXT_PUBLIC_SEGMENTATION_MODEL_PATH', '');
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '/CollectionBuddy');

    expect(fingerprintModelUrl()).toBe(
      `${location.origin}/CollectionBuddy/models/dinov2-small-int8.onnx`,
    );
  });

  it('serves it from NEXT_PUBLIC_SEGMENTATION_MODEL_PATH when that is set', () => {
    vi.stubEnv(
      'NEXT_PUBLIC_SEGMENTATION_MODEL_PATH',
      'https://assets.example.test/cb/',
    );

    expect(fingerprintModelUrl()).toBe(
      'https://assets.example.test/cb/dinov2-small-int8.onnx',
    );
  });

  it('serves the very model whose name the fingerprints are stored under', () => {
    const file = new URL(fingerprintModelUrl()).pathname.split('/').at(-1);

    expect(file).toBe(`${FINGERPRINT_MODEL}.onnx`);
  });
});

describe('openFingerprinter', () => {
  it('asks one module worker for each photo’s fingerprint, in turn', async () => {
    const fingerprinter = openFingerprinter();
    const worker = lastWorker();
    const first = fingerprinter.fingerprint(photo);
    const second = fingerprinter.fingerprint(photo);
    await settle();

    expect(worker.options).toEqual({ type: 'module' });
    expect(worker.url.pathname).toMatch(/\/photo\.worker\.ts$/);
    expect(worker.requests).toEqual([
      {
        kind: 'fingerprint',
        file: photo,
        modelUrl: fingerprintModelUrl(),
        view: {},
      },
    ]);

    worker.reply({ kind: 'fingerprint', fingerprint: vector });
    await expect(first).resolves.toBe(vector);
    await settle();
    expect(worker.requests).toHaveLength(2);

    const other = new Float32Array([1, 0]);
    worker.reply({ kind: 'fingerprint', fingerprint: other });
    await expect(second).resolves.toBe(other);
    expect(FakeWorker.created).toHaveLength(1);
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it('asks for another look at the photo when told which', async () => {
    void openFingerprinter().fingerprint(photo, { quarterTurns: 2 });
    await settle();

    expect(lastWorker().requests).toMatchObject([
      { file: photo, view: { quarterTurns: 2 } },
    ]);
  });

  it('forwards download progress until the answer is in', async () => {
    const onProgress = vi.fn();
    const fingerprinter = openFingerprinter({ onProgress });
    const pending = fingerprinter.fingerprint(photo);
    await settle();
    lastWorker().reply({ kind: 'progress', loaded: 5, total: 10 });

    expect(onProgress).toHaveBeenCalledWith({ loaded: 5, total: 10 });

    lastWorker().reply({ kind: 'fingerprint', fingerprint: vector });
    await expect(pending).resolves.toBe(vector);
  });

  it('ignores progress when nobody listens for it', async () => {
    const pending = openFingerprinter().fingerprint(photo);
    await settle();
    lastWorker().reply({ kind: 'progress', loaded: 5, total: 10 });
    lastWorker().reply({ kind: 'fingerprint', fingerprint: vector });

    await expect(pending).resolves.toBe(vector);
  });

  it("rejects with the worker's reason, and runs the next request all the same", async () => {
    const fingerprinter = openFingerprinter();
    const failed = fingerprinter.fingerprint(photo);
    const next = fingerprinter.fingerprint(photo);
    await settle();
    lastWorker().reply({ kind: 'failed', message: 'Error: HTTP 404' });

    await expect(failed).rejects.toThrow(new Error('Error: HTTP 404'));
    await settle();
    lastWorker().reply({ kind: 'fingerprint', fingerprint: vector });
    await expect(next).resolves.toBe(vector);
  });

  it('rejects a reply meant for a preload', async () => {
    const pending = openFingerprinter().fingerprint(photo);
    await settle();
    lastWorker().reply({ kind: 'fingerprint-preloaded' });

    await expect(pending).rejects.toThrow(
      new Error(
        'Unexpected reply from the fingerprint worker: fingerprint-preloaded',
      ),
    );
  });

  it('rejects when the worker itself errors', async () => {
    const pending = openFingerprinter().fingerprint(photo);
    await settle();
    lastWorker().fail('script failed');

    await expect(pending).rejects.toThrow(new Error('script failed'));
  });

  // A worker whose script a deploy removed errors once, while the first thumbnail still downloads, and answers nothing after.
  it('rejects a request made after the worker errored, asking it nothing', async () => {
    const fingerprinter = openFingerprinter();
    lastWorker().fail('script failed');

    await expect(fingerprinter.fingerprint(photo)).rejects.toThrow(
      new Error('script failed'),
    );
    expect(lastWorker().requests).toEqual([]);
  });

  it('rejects every request waiting behind the one the worker errored in', async () => {
    const fingerprinter = openFingerprinter();
    const running = fingerprinter.fingerprint(photo);
    const waiting = fingerprinter.fingerprint(photo);
    await settle();
    lastWorker().fail('script failed');

    await expect(running).rejects.toThrow(new Error('script failed'));
    await expect(waiting).rejects.toThrow(new Error('script failed'));
    expect(lastWorker().requests).toHaveLength(1);
  });

  it('preloads the model in the same worker', async () => {
    const fingerprinter = openFingerprinter();
    const pending = fingerprinter.preload();
    await settle();
    lastWorker().reply({ kind: 'fingerprint-preloaded' });

    await expect(pending).resolves.toBeUndefined();
    expect(lastWorker().requests).toEqual([
      { kind: 'preload-fingerprint', modelUrl: fingerprintModelUrl() },
    ]);
  });

  it('rejects a preload the worker fails, or answers with a fingerprint', async () => {
    const fingerprinter = openFingerprinter();
    const failed = fingerprinter.preload();
    const confused = fingerprinter.preload();
    await settle();
    lastWorker().reply({ kind: 'failed', message: 'Error: offline' });
    await expect(failed).rejects.toThrow(new Error('Error: offline'));

    await settle();
    lastWorker().reply({ kind: 'fingerprint', fingerprint: vector });
    await expect(confused).rejects.toThrow(
      'Unexpected reply from the fingerprint worker: fingerprint',
    );
  });

  it('ends the worker when closed', () => {
    openFingerprinter().close();

    expect(lastWorker().terminate).toHaveBeenCalledOnce();
  });

  describe('when the caller aborts', () => {
    it('stops the worker at once, and every request still waiting its turn', async () => {
      const controller = new AbortController();
      const fingerprinter = openFingerprinter({ signal: controller.signal });
      const running = fingerprinter.fingerprint(photo);
      const waiting = fingerprinter.fingerprint(photo);
      await settle();

      controller.abort(new Error('closed'));

      await expect(running).rejects.toThrow(new Error('closed'));
      await expect(waiting).rejects.toThrow(new Error('closed'));
      expect(lastWorker().terminate).toHaveBeenCalledOnce();
      expect(lastWorker().requests).toHaveLength(1);
    });

    it('rejects with an Error even when the abort reason is not one', async () => {
      const controller = new AbortController();
      const pending = openFingerprinter({
        signal: controller.signal,
      }).fingerprint(photo);
      await settle();

      controller.abort('dialog closed');

      await expect(pending).rejects.toThrow(new Error('dialog closed'));
    });

    it('asks the worker nothing for an already aborted request', async () => {
      const controller = new AbortController();
      controller.abort(new Error('closed'));
      const pending = openFingerprinter({
        signal: controller.signal,
      }).fingerprint(photo);
      const outcome = pending.catch((error: unknown) => error);
      await settle();

      expect(lastWorker().requests).toEqual([]);
      expect(await outcome).toEqual(new Error('closed'));
    });

    it('stops listening once the answer is in', async () => {
      const controller = new AbortController();
      const fingerprinter = openFingerprinter({ signal: controller.signal });
      const answered = fingerprinter.fingerprint(photo);
      await settle();
      lastWorker().reply({ kind: 'fingerprint', fingerprint: vector });
      await answered;

      controller.abort();

      expect(lastWorker().terminate).not.toHaveBeenCalled();
    });

    it('stops listening once the worker has errored', async () => {
      const controller = new AbortController();
      const fingerprinter = openFingerprinter({ signal: controller.signal });
      const errored = fingerprinter.fingerprint(photo);
      await settle();
      lastWorker().fail('script failed');
      await expect(errored).rejects.toThrow('script failed');

      controller.abort();

      expect(lastWorker().terminate).not.toHaveBeenCalled();
    });
  });
});

describe('preloadFingerprintModel', () => {
  it('asks a worker only to open the model, then ends it', async () => {
    const onProgress = vi.fn();
    const pending = preloadFingerprintModel({ onProgress });
    await settle();
    const worker = lastWorker();
    worker.reply({ kind: 'progress', loaded: 1, total: 2 });
    worker.reply({ kind: 'fingerprint-preloaded' });

    await expect(pending).resolves.toBeUndefined();
    expect(onProgress).toHaveBeenCalledWith({ loaded: 1, total: 2 });
    expect(worker.requests).toEqual([
      { kind: 'preload-fingerprint', modelUrl: fingerprintModelUrl() },
    ]);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('ends the worker when the download fails too', async () => {
    const pending = preloadFingerprintModel();
    await settle();
    lastWorker().reply({ kind: 'failed', message: 'Error: HTTP 404' });

    await expect(pending).rejects.toThrow('HTTP 404');
    expect(lastWorker().terminate).toHaveBeenCalledOnce();
  });
});

describe('isFingerprintModelCached', () => {
  it('looks the model up in its own cache, under the URL lookups download it from', async () => {
    const match = vi.fn(async () => new Response('model'));
    const open = vi.fn(async () => ({ match }));
    vi.stubGlobal('caches', { open });

    expect(await isFingerprintModelCached()).toBe(true);
    expect(open).toHaveBeenCalledWith('cb-fingerprint-model');
    expect(match).toHaveBeenCalledWith(fingerprintModelUrl());
    expect(FakeWorker.created).toEqual([]);
  });
});
