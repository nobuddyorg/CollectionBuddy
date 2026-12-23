import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({
  loadModel: vi.fn(),
  create: vi.fn(),
  run: vi.fn(),
  tensors: [] as unknown[][],
}));
vi.mock('onnxruntime-web/wasm', () => ({
  InferenceSession: { create: runtime.create },
  Tensor: class {
    constructor(...args: unknown[]) {
      runtime.tensors.push(args);
    }
  },
}));
vi.mock('./modelDownload', () => ({ loadModel: runtime.loadModel }));
// DINOv2's real 224 input is 150k values per photo under Stryker's instrumentation; the job only passes the size through.
vi.mock('./fingerprintTensor', async (importActual) => ({
  ...(await importActual<typeof import('./fingerprintTensor')>()),
  FINGERPRINT_INPUT: 8,
}));

import type { FingerprintReply, FingerprintRequest } from './fingerprintJob';
import {
  FINGERPRINT_DIMENSIONS,
  toFingerprintInput,
} from './fingerprintTensor';

const MODEL_URL = 'https://example.test/models/dinov2.onnx';
const photo = new Blob(['jpeg'], { type: 'image/jpeg' });
const fingerprintRequest = {
  kind: 'fingerprint' as const,
  file: photo,
  modelUrl: MODEL_URL,
  view: {},
};
const preloadRequest = {
  kind: 'preload-fingerprint' as const,
  modelUrl: MODEL_URL,
};
const modelBytes = new Uint8Array([1, 2, 3]);

/** A ramp, never see-through, so the test can follow the pixels into the tensor. */
const ramp = (width: number, height: number) =>
  Uint8ClampedArray.from(
    { length: width * height * 4 },
    (_, i) => (i % 255) + 1,
  );
/** What the decoded photo reads back as: the ramp, unless a test cuts it out. */
let photoPixels = ramp;

/** A [CLS] token of (3, 4, 0, ...) and a second token after it, which the fingerprint must ignore. */
function hiddenState(): Float32Array {
  const state = new Float32Array(FINGERPRINT_DIMENSIONS * 2).fill(9);
  state.fill(0, 0, FINGERPRINT_DIMENSIONS);
  state.set([3, 4]);
  return state;
}

// Worker-only canvas APIs, faked just far enough to record how the photo is painted.
const canvases: { width: number; height: number }[] = [];
/** False for Firefox, whose 2D context has no imageSmoothingQuality. */
let smoothsItself = true;
const painted: unknown[][] = [];
const bitmap = { width: 40, height: 20, close: vi.fn() };

class FakeOffscreenCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    canvases.push({ width, height });
  }

  getContext(type: string) {
    if (type !== '2d') throw new Error(`no ${type} context`);
    const context = {
      canvas: this,
      fillStyle: '#000000',
      ...(smoothsItself && { imageSmoothingQuality: 'low' }),
      translate: (x: number, y: number) => painted.push(['translate', x, y]),
      rotate: (angle: number) => painted.push(['rotate', angle]),
      fillRect: (...area: number[]) =>
        painted.push(['fillRect', context.fillStyle, ...area]),
      drawImage: (...args: unknown[]) =>
        painted.push(['drawImage', context.imageSmoothingQuality, ...args]),
      getImageData: (x: number, y: number, width: number, height: number) => {
        painted.push(['getImageData', x, y, width, height]);
        return { data: photoPixels(width, height) };
      },
    };
    return context;
  }
}

let handleFingerprintRequest: typeof import('./fingerprintJob').handleFingerprintRequest;

async function repliesTo(request: FingerprintRequest) {
  const replies: FingerprintReply[] = [];
  await handleFingerprintRequest(request, (reply) => replies.push(reply));
  return replies;
}

/** A promise the test settles by hand, to hold a model download open. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('handleFingerprintRequest', () => {
  beforeEach(async () => {
    canvases.length = 0;
    painted.length = 0;
    photoPixels = ramp;
    smoothsItself = true;
    runtime.tensors.length = 0;
    bitmap.close.mockClear();
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => bitmap),
    );
    runtime.loadModel
      .mockReset()
      .mockImplementation(
        async (
          _model: unknown,
          onProgress: (loaded: number, total: number) => void,
        ) => {
          onProgress(50, 100);
          return modelBytes;
        },
      );
    runtime.run
      .mockReset()
      .mockResolvedValue({ last_hidden_state: { data: hiddenState() } });
    runtime.create.mockReset().mockResolvedValue({
      inputNames: ['pixel_values'],
      outputNames: ['last_hidden_state', 'pooler_output'],
      run: runtime.run,
    });
    // The open session lives as long as the module, so each test starts with a fresh worker's.
    vi.resetModules();
    ({ handleFingerprintRequest } = await import('./fingerprintJob'));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('answers with the [CLS] token at unit length, after the download progress', async () => {
    const replies = await repliesTo(fingerprintRequest);

    expect(replies).toHaveLength(2);
    expect(replies[0]).toEqual({ kind: 'progress', loaded: 50, total: 100 });
    const last = replies[1];
    if (last.kind !== 'fingerprint') throw new Error('expected a fingerprint');
    expect(last.fingerprint).toBeInstanceOf(Float32Array);
    expect(last.fingerprint).toHaveLength(FINGERPRINT_DIMENSIONS);
    expect(Array.from(last.fingerprint.slice(0, 3))).toEqual([
      expect.closeTo(0.6),
      expect.closeTo(0.8),
      0,
    ]);
  });

  it('opens the model from its own cache on the wasm backend', async () => {
    await repliesTo(fingerprintRequest);

    expect(runtime.loadModel).toHaveBeenCalledWith(
      { url: MODEL_URL, cache: 'cb-fingerprint-model' },
      expect.any(Function),
    );
    expect(runtime.create).toHaveBeenCalledWith(modelBytes, {
      executionProviders: ['wasm'],
    });
  });

  it('decodes the photo upright and paints its centre square on white, smoothly, at the model size', async () => {
    const createImageBitmap = vi.fn(async () => bitmap);
    vi.stubGlobal('createImageBitmap', createImageBitmap);

    await repliesTo(fingerprintRequest);

    expect(createImageBitmap).toHaveBeenCalledWith(photo, {
      imageOrientation: 'from-image',
    });
    expect(canvases).toEqual([{ width: 8, height: 8 }]);
    // The 40 x 20 photo's middle 224/256 of its shorter side: 18 x 18, from (11, 1).
    expect(painted).toEqual([
      ['fillRect', '#ffffff', 0, 0, 8, 8],
      ['translate', 4, 4],
      ['rotate', 0],
      ['translate', -4, -4],
      ['drawImage', 'high', bitmap, 11, 1, 18, 18, 0, 0, 8, 8],
      ['getImageData', 0, 0, 8, 8],
    ]);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it('turns the photo about its middle, over the white, by the quarter turns asked for', async () => {
    await repliesTo({ ...fingerprintRequest, view: { quarterTurns: 3 } });

    expect(painted.slice(0, 4)).toEqual([
      ['fillRect', '#ffffff', 0, 0, 8, 8],
      ['translate', 4, 4],
      ['rotate', (3 * Math.PI) / 2],
      ['translate', -4, -4],
    ]);
  });

  it('crops closer when asked for a smaller share', async () => {
    await repliesTo({ ...fingerprintRequest, view: { cropShare: 0.6 } });

    expect(painted).toContainEqual([
      ...['drawImage', 'high', bitmap],
      ...[14, 4, 12, 12],
      ...[0, 0, 8, 8],
    ]);
  });

  // Firefox shrinks with a bare bilinear filter, so the photo would match its own stored thumbnail badly.
  it('halves the photo on the way where the browser would skip pixels', async () => {
    smoothsItself = false;

    await repliesTo(fingerprintRequest);

    expect(canvases).toEqual([
      { width: 8, height: 8 },
      { width: 9, height: 9 },
    ]);
    expect(painted).toContainEqual([
      ...['drawImage', undefined, bitmap],
      ...[11, 1, 18, 18],
      ...[0, 0, 9, 9],
    ]);
  });

  describe('for a cut-out', () => {
    const cutout = new Blob(['webp'], { type: 'image/webp' });

    beforeEach(() => {
      // See-through but for two rows, on the 8 x 4 copy of the 40 x 20 photo the outline is read from.
      photoPixels = (width, height) =>
        ramp(width, height).map((value, index) =>
          index % 4 === 3 && ![1, 2].includes(Math.floor(index / 4 / width))
            ? 0
            : value,
        );
    });

    it('shows the whole outline, past the photo’s edge on white, however close the crop asked for', async () => {
      await repliesTo({
        ...fingerprintRequest,
        file: cutout,
        view: { cropShare: 0.6 },
      });

      expect(canvases).toEqual([
        { width: 8, height: 4 },
        { width: 8, height: 8 },
      ]);
      expect(painted).toEqual([
        ['drawImage', 'high', bitmap, 0, 0, 40, 20, 0, 0, 8, 4],
        ['getImageData', 0, 0, 8, 4],
        ['fillRect', '#ffffff', 0, 0, 8, 8],
        ['translate', 4, 4],
        ['rotate', 0],
        ['translate', -4, -4],
        ['drawImage', 'high', bitmap, 0, 0, 40, 20, 0, 2, 8, 4],
        ['getImageData', 0, 0, 8, 8],
      ]);
    });

    it('looks for no outline in a JPEG, which has no transparency to read', async () => {
      await repliesTo(fingerprintRequest);

      expect(canvases).toEqual([{ width: 8, height: 8 }]);
    });
  });

  it('takes the centre square of a photo that could be see-through and is not', async () => {
    const webp = new Blob(['webp'], { type: 'image/webp' });

    await repliesTo({ ...fingerprintRequest, file: webp });

    expect(painted.at(-2)).toEqual([
      ...['drawImage', 'high', bitmap],
      ...[11, 1, 18, 18],
      ...[0, 0, 8, 8],
    ]);
  });

  it('feeds the painted pixels to the model as its 1x3xNxN float input, under its input name', async () => {
    await repliesTo(fingerprintRequest);

    expect(runtime.tensors).toEqual([
      ['float32', toFingerprintInput(photoPixels(8, 8)), [1, 3, 8, 8]],
    ]);
    const [feeds] = runtime.run.mock.calls[0] as [Record<string, unknown>];
    expect(Object.keys(feeds)).toEqual(['pixel_values']);
    expect(Object.values(feeds)[0]).toBeInstanceOf(
      (await import('onnxruntime-web/wasm')).Tensor,
    );
  });

  it('opens the model once for every photo of one model, and again for another model', async () => {
    await repliesTo(fingerprintRequest);
    const second = await repliesTo(fingerprintRequest);

    expect(second.map((reply) => reply.kind)).toEqual(['fingerprint']);
    expect(runtime.loadModel).toHaveBeenCalledOnce();
    expect(runtime.create).toHaveBeenCalledOnce();
    expect(runtime.run).toHaveBeenCalledTimes(2);

    await repliesTo({ ...fingerprintRequest, modelUrl: `${MODEL_URL}?v=2` });

    expect(runtime.loadModel).toHaveBeenCalledTimes(2);
    expect(runtime.loadModel).toHaveBeenLastCalledWith(
      { url: `${MODEL_URL}?v=2`, cache: 'cb-fingerprint-model' },
      expect.any(Function),
    );
  });

  it('preloads by opening the model only, reporting progress', async () => {
    const createImageBitmap = vi.fn(async () => bitmap);
    vi.stubGlobal('createImageBitmap', createImageBitmap);

    expect(await repliesTo(preloadRequest)).toEqual([
      { kind: 'progress', loaded: 50, total: 100 },
      { kind: 'fingerprint-preloaded' },
    ]);
    expect(runtime.create).toHaveBeenCalledOnce();
    expect(createImageBitmap).not.toHaveBeenCalled();
    expect(runtime.run).not.toHaveBeenCalled();
  });

  it('keeps the preloaded model open for the first photo', async () => {
    await repliesTo(preloadRequest);

    const replies = await repliesTo(fingerprintRequest);

    expect(replies.map((reply) => reply.kind)).toEqual(['fingerprint']);
    expect(runtime.loadModel).toHaveBeenCalledOnce();
  });

  it('answers failed, with the reason, when the model cannot load, and tries again on the next request', async () => {
    runtime.loadModel.mockRejectedValueOnce(new Error('HTTP 404'));

    expect(await repliesTo(preloadRequest)).toEqual([
      { kind: 'failed', message: 'Error: HTTP 404' },
    ]);
    const retried = await repliesTo(fingerprintRequest);

    expect(retried.at(-1)?.kind).toBe('fingerprint');
    expect(runtime.loadModel).toHaveBeenCalledTimes(2);
  });

  it('keeps the newer model open when an older model’s open fails after it', async () => {
    const older = deferred<Uint8Array>();
    runtime.loadModel.mockReturnValueOnce(older.promise);
    const olderReplies = repliesTo(preloadRequest);
    const newer = { ...preloadRequest, modelUrl: `${MODEL_URL}?v=2` };
    expect(await repliesTo(newer)).toContainEqual({
      kind: 'fingerprint-preloaded',
    });

    older.reject(new Error('offline'));
    expect(await olderReplies).toEqual([
      { kind: 'failed', message: 'Error: offline' },
    ]);
    await repliesTo({ ...fingerprintRequest, modelUrl: newer.modelUrl });

    expect(runtime.loadModel).toHaveBeenCalledTimes(2);
  });

  it('opens afresh after two models both fail to open, the newer first', async () => {
    const older = deferred<Uint8Array>();
    const newer = deferred<Uint8Array>();
    runtime.loadModel
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newer.promise);
    const olderReplies = repliesTo(preloadRequest);
    const newerReplies = repliesTo({
      ...preloadRequest,
      modelUrl: `${MODEL_URL}?v=2`,
    });

    newer.reject(new Error('HTTP 500'));
    expect(await newerReplies).toEqual([
      { kind: 'failed', message: 'Error: HTTP 500' },
    ]);
    older.reject(new Error('HTTP 404'));
    expect(await olderReplies).toEqual([
      { kind: 'failed', message: 'Error: HTTP 404' },
    ]);

    expect((await repliesTo(fingerprintRequest)).at(-1)?.kind).toBe(
      'fingerprint',
    );
    expect(runtime.loadModel).toHaveBeenCalledTimes(3);
  });

  it('answers failed when the model gives no float32 output', async () => {
    runtime.run.mockResolvedValue({
      last_hidden_state: { data: new Uint8Array(FINGERPRINT_DIMENSIONS) },
    });

    expect(await repliesTo(fingerprintRequest)).toContainEqual({
      kind: 'failed',
      message: 'Error: The fingerprint model returned no float32 output',
    });
  });

  it('answers failed for a file the browser cannot decode', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => {
        throw new DOMException(
          'The source image could not be decoded.',
          'InvalidStateError',
        );
      }),
    );

    expect((await repliesTo(fingerprintRequest)).at(-1)).toEqual({
      kind: 'failed',
      message: 'InvalidStateError: The source image could not be decoded.',
    });
    expect(runtime.run).not.toHaveBeenCalled();
  });

  it('closes the decoded photo even when painting it fails', async () => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          throw new Error('no canvas');
        }
      },
    );

    const replies = await repliesTo(fingerprintRequest);

    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(replies.at(-1)).toEqual({
      kind: 'failed',
      message: 'Error: no canvas',
    });
  });
});
