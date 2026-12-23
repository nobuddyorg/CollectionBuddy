// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CutoutReply, CutoutRequest } from './backgroundRemovalJob';
import {
  segmentationModelUrl,
  removeBackground,
  cropToObject,
  NoObjectFoundError,
  preloadSegmentationModel,
  isSegmentationModelCached,
} from './backgroundRemoval';

/** Stands in for the module worker: records what the page asks and answers with whatever the test replies. */
class FakeWorker {
  static created: FakeWorker[] = [];
  onmessage: ((event: MessageEvent<CutoutReply>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  requests: CutoutRequest[] = [];
  terminate = vi.fn();

  constructor(
    readonly url: URL,
    readonly options: WorkerOptions,
  ) {
    FakeWorker.created.push(this);
  }

  postMessage(request: CutoutRequest) {
    this.requests.push(request);
  }

  reply(data: CutoutReply) {
    this.onmessage!(new MessageEvent('message', { data }));
  }
}

const lastWorker = () => FakeWorker.created.at(-1)!;
const photo = new Blob(['jpeg'], { type: 'image/jpeg' });
const cutout = {
  blob: new Blob(['png'], { type: 'image/png' }),
  width: 10,
  height: 10,
  mode: 'ellipse' as const,
  fillRatio: 0.97,
};

beforeEach(() => {
  FakeWorker.created = [];
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('segmentationModelUrl', () => {
  it("serves the model from the site's own models folder, under its base path", () => {
    vi.stubEnv('NEXT_PUBLIC_SEGMENTATION_MODEL_PATH', '');
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '/CollectionBuddy');

    expect(segmentationModelUrl()).toBe(
      `${location.origin}/CollectionBuddy/models/isnet-general-use-fp16.onnx`,
    );
  });

  it('serves it from the site root without a base path', () => {
    vi.stubEnv('NEXT_PUBLIC_SEGMENTATION_MODEL_PATH', '');
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', undefined);

    expect(segmentationModelUrl()).toBe(
      `${location.origin}/models/isnet-general-use-fp16.onnx`,
    );
  });

  it('serves it from NEXT_PUBLIC_SEGMENTATION_MODEL_PATH when that is set', () => {
    vi.stubEnv(
      'NEXT_PUBLIC_SEGMENTATION_MODEL_PATH',
      'https://assets.example.test/cb/',
    );

    expect(segmentationModelUrl()).toBe(
      'https://assets.example.test/cb/isnet-general-use-fp16.onnx',
    );
  });
});

describe('removeBackground', () => {
  it('asks a module worker to cut out the photo, with the defaults', async () => {
    vi.stubEnv(
      'NEXT_PUBLIC_SEGMENTATION_MODEL_PATH',
      'https://assets.example.test/',
    );
    const pending = removeBackground(photo);
    const worker = lastWorker();
    worker.reply({ kind: 'cut-out', cutout });

    await expect(pending).resolves.toBe(cutout);
    expect(worker.options).toEqual({ type: 'module' });
    expect(worker.url.pathname).toMatch(/\/photo\.worker\.ts$/);
    expect(worker.requests).toEqual([
      {
        kind: 'cut-out',
        file: photo,
        modelUrl: 'https://assets.example.test/isnet-general-use-fp16.onnx',
        maxSide: 2048,
        minFillRatio: 0.985,
        margin: 0.08,
      },
    ]);
  });

  it('passes a caller-chosen size cap, fill ratio and margin through', async () => {
    const pending = removeBackground(photo, {
      maxSide: 1000,
      minFillRatio: 0.8,
      margin: 0,
    });
    lastWorker().reply({ kind: 'cut-out', cutout });
    await pending;

    expect(lastWorker().requests[0]).toMatchObject({
      maxSide: 1000,
      minFillRatio: 0.8,
      margin: 0,
    });
  });

  it('forwards progress and ends the worker once the answer is in', async () => {
    const onProgress = vi.fn();
    const pending = removeBackground(photo, { onProgress });
    const worker = lastWorker();
    worker.reply({ kind: 'progress', progress: { stage: 'analyze' } });

    expect(onProgress).toHaveBeenCalledWith({ stage: 'analyze' });
    expect(worker.terminate).not.toHaveBeenCalled();

    worker.reply({ kind: 'cut-out', cutout });
    await pending;
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('ignores progress when nobody listens for it', async () => {
    const pending = removeBackground(photo);
    lastWorker().reply({ kind: 'progress', progress: { stage: 'analyze' } });
    lastWorker().reply({ kind: 'cut-out', cutout });

    await expect(pending).resolves.toBe(cutout);
  });

  it('rejects with NoObjectFoundError when the photo shows no object', async () => {
    const pending = removeBackground(photo);
    lastWorker().reply({ kind: 'no-object' });

    await expect(pending).rejects.toBeInstanceOf(NoObjectFoundError);
    await expect(pending).rejects.toHaveProperty('name', 'NoObjectFoundError');
    await expect(pending).rejects.toThrow('no object');
  });

  it("rejects with the worker's reason when it fails", async () => {
    const pending = removeBackground(photo);
    lastWorker().reply({ kind: 'failed', message: 'Error: HTTP 404' });

    await expect(pending).rejects.toThrow('Error: HTTP 404');
  });

  it('rejects on a reply meant for a preload', async () => {
    const pending = removeBackground(photo);
    lastWorker().reply({ kind: 'preloaded' });

    await expect(pending).rejects.toThrow('Unexpected reply');
  });

  it('rejects, and ends the worker, when the worker itself errors', async () => {
    const pending = removeBackground(photo);
    const worker = lastWorker();
    worker.onerror!(new ErrorEvent('error', { message: 'script failed' }));

    await expect(pending).rejects.toThrow('script failed');
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('stops the worker at once when the caller aborts', async () => {
    const controller = new AbortController();
    const pending = removeBackground(photo, { signal: controller.signal });
    const worker = lastWorker();

    controller.abort(new Error('closed'));

    await expect(pending).rejects.toThrow('closed');
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('rejects with an Error even when the abort reason is not one', async () => {
    const controller = new AbortController();
    const pending = removeBackground(photo, { signal: controller.signal });

    controller.abort('dialog closed');

    await expect(pending).rejects.toThrow(new Error('dialog closed'));
  });

  it('starts no worker for an already aborted request', async () => {
    const controller = new AbortController();
    controller.abort(new Error('closed'));

    await expect(
      removeBackground(photo, { signal: controller.signal }),
    ).rejects.toThrow('closed');
    expect(FakeWorker.created).toHaveLength(0);
  });

  it('stops listening for an abort once the answer is in', async () => {
    const controller = new AbortController();
    const pending = removeBackground(photo, { signal: controller.signal });
    const worker = lastWorker();
    worker.reply({ kind: 'cut-out', cutout });
    await pending;

    controller.abort();

    expect(worker.terminate).toHaveBeenCalledOnce();
  });
});

describe('cropToObject', () => {
  const crop = {
    blob: new Blob(['png'], { type: 'image/png' }),
    width: 40,
    height: 30,
    transparent: false,
  };

  it('asks the photo worker to crop the photo to its object, with the cut-out’s defaults', async () => {
    const pending = cropToObject(photo);
    lastWorker().reply({ kind: 'cropped', crop });

    await expect(pending).resolves.toEqual({ kind: 'cropped', crop });
    expect(lastWorker().requests).toEqual([
      {
        kind: 'crop-to-object',
        file: photo,
        modelUrl: segmentationModelUrl(),
        maxSide: 2048,
        minFillRatio: 0.985,
        margin: 0.08,
      },
    ]);
  });

  it('passes a caller-chosen margin through, and forwards progress', async () => {
    const onProgress = vi.fn();
    const pending = cropToObject(photo, { margin: 0.2, onProgress });
    lastWorker().reply({ kind: 'progress', progress: { stage: 'analyze' } });
    lastWorker().reply({ kind: 'already-framed' });

    await expect(pending).resolves.toEqual({ kind: 'already-framed' });
    expect(onProgress).toHaveBeenCalledWith({ stage: 'analyze' });
    expect(lastWorker().requests[0]).toMatchObject({ margin: 0.2 });
  });

  it('rejects with NoObjectFoundError when there is no object to crop to', async () => {
    const pending = cropToObject(photo);
    lastWorker().reply({ kind: 'no-object' });

    await expect(pending).rejects.toBeInstanceOf(NoObjectFoundError);
  });

  it("rejects with the worker's reason when it fails, or on a reply meant for a cut-out", async () => {
    const failed = cropToObject(photo);
    lastWorker().reply({ kind: 'failed', message: 'Error: HTTP 404' });
    await expect(failed).rejects.toThrow('Error: HTTP 404');

    const confused = cropToObject(photo);
    lastWorker().reply({ kind: 'cut-out', cutout });
    await expect(confused).rejects.toThrow('Unexpected reply');
  });
});

describe('preloadSegmentationModel', () => {
  it('asks the worker only to download the model', async () => {
    vi.stubEnv(
      'NEXT_PUBLIC_SEGMENTATION_MODEL_PATH',
      'https://assets.example.test/',
    );
    const onProgress = vi.fn();
    const pending = preloadSegmentationModel({ onProgress });
    const worker = lastWorker();
    worker.reply({
      kind: 'progress',
      progress: { stage: 'download', loaded: 1, total: 2 },
    });
    worker.reply({ kind: 'preloaded' });

    await expect(pending).resolves.toBeUndefined();
    expect(worker.requests).toEqual([
      {
        kind: 'preload',
        modelUrl: 'https://assets.example.test/isnet-general-use-fp16.onnx',
      },
    ]);
    expect(onProgress).toHaveBeenCalledWith({
      stage: 'download',
      loaded: 1,
      total: 2,
    });
  });

  it('works without options', async () => {
    const pending = preloadSegmentationModel();
    lastWorker().reply({ kind: 'preloaded' });

    await expect(pending).resolves.toBeUndefined();
  });

  it('rejects when the download fails', async () => {
    const pending = preloadSegmentationModel();
    lastWorker().reply({ kind: 'failed', message: 'Error: HTTP 404' });

    await expect(pending).rejects.toThrow('HTTP 404');
  });
});

describe('isSegmentationModelCached', () => {
  it('looks the model up under the URL cut-outs download it from', async () => {
    const match = vi.fn(async () => new Response('model'));
    vi.stubGlobal('caches', { open: vi.fn(async () => ({ match })) });

    expect(await isSegmentationModelCached()).toBe(true);
    expect(match).toHaveBeenCalledWith(segmentationModelUrl());
    expect(FakeWorker.created).toEqual([]);
  });
});
