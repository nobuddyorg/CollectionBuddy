import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const model = vi.hoisted(() => ({
  loadModel: vi.fn(),
  runModel: vi.fn(),
}));
vi.mock('./segmentationModel', () => ({ runModel: model.runModel }));
vi.mock('./modelDownload', () => ({ loadModel: model.loadModel }));
// ISNet's real 1024 input takes seconds per test under Stryker's instrumentation; the job only passes the size through.
vi.mock('./isnetTensor', async (importActual) => ({
  ...(await importActual<typeof import('./isnetTensor')>()),
  MODEL_SIZE: 64,
}));

import { handleRequest, type CutoutReply } from './backgroundRemovalJob';
import { MODEL_SIZE } from './isnetTensor';

const PHOTO = { width: 40, height: 20 };

/** A prediction with a disc of `radius` model pixels in the middle, or nothing at all for 0. */
function discPrediction(radius: number): Float32Array {
  const prediction = new Float32Array(MODEL_SIZE * MODEL_SIZE);
  const centre = MODEL_SIZE / 2;
  for (let y = 0; y < MODEL_SIZE; y += 1) {
    for (let x = 0; x < MODEL_SIZE; x += 1) {
      if (Math.hypot(x - centre, y - centre) < radius) {
        prediction[y * MODEL_SIZE + x] = 1;
      }
    }
  }
  return prediction;
}

// Worker-only canvas APIs, faked just far enough to carry pixels through the job.
const drawn: { from: number[]; to: number[]; smoothing?: string }[] = [];
/** False for Firefox, whose 2D context has no imageSmoothingQuality. */
let smoothsItself = true;
const encoded: { data: Uint8ClampedArray; width: number; height: number }[] =
  [];
const bitmap = { ...PHOTO, close: vi.fn() };
/** What the decoded photo reads back as: opaque grey unless a test draws something else. */
let photoPixels = (width: number, height: number) =>
  new Uint8ClampedArray(width * height * 4).fill(200);

class FakeOffscreenCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  getContext(type: string) {
    if (type !== '2d') throw new Error(`no ${type} context`);
    const context: { imageSmoothingQuality?: string } = {
      ...(smoothsItself && { imageSmoothingQuality: 'low' }),
    };
    return Object.assign(context, {
      drawImage: (_source: unknown, ...area: number[]) =>
        drawn.push({
          from: area.slice(0, 4),
          to: area.slice(4),
          smoothing: context.imageSmoothingQuality,
        }),
      getImageData: (
        _x: number,
        _y: number,
        width: number,
        height: number,
      ) => ({ data: photoPixels(width, height) }),
      putImageData: (image: {
        data: Uint8ClampedArray;
        width: number;
        height: number;
      }) => encoded.push(image),
    });
  }

  async convertToBlob(options: { type: string }) {
    return new Blob(['png'], options);
  }
}

class FakeImageData {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number,
  ) {}
}

async function repliesTo(request: Parameters<typeof handleRequest>[0]) {
  const replies: CutoutReply[] = [];
  await handleRequest(request, (reply) => replies.push(reply));
  return replies;
}

const cutOutRequest = {
  kind: 'cut-out' as const,
  file: new Blob(['jpeg'], { type: 'image/jpeg' }),
  modelUrl: 'https://example.test/models/isnet.onnx',
  maxSide: 2048,
  minFillRatio: 0.9,
  margin: 0,
};

describe('handleRequest', () => {
  beforeEach(() => {
    drawn.length = 0;
    smoothsItself = true;
    encoded.length = 0;
    photoPixels = (width, height) =>
      new Uint8ClampedArray(width * height * 4).fill(200);
    bitmap.close.mockClear();
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    vi.stubGlobal('ImageData', FakeImageData);
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => bitmap),
    );
    model.loadModel
      .mockReset()
      .mockImplementation(
        async (
          _url: string,
          onProgress: (loaded: number, total: number) => void,
        ) => {
          onProgress(50, 100);
          return new Uint8Array([1]);
        },
      );
    model.runModel.mockReset().mockResolvedValue(discPrediction(12.5));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preloads by downloading the model only, reporting progress', async () => {
    const replies = await repliesTo({
      kind: 'preload',
      modelUrl: cutOutRequest.modelUrl,
    });

    expect(replies).toEqual([
      {
        kind: 'progress',
        progress: { stage: 'download', loaded: 50, total: 100 },
      },
      { kind: 'preloaded' },
    ]);
    expect(model.loadModel).toHaveBeenCalledWith(
      { url: cutOutRequest.modelUrl, cache: 'cb-segmentation-model' },
      expect.any(Function),
    );
    expect(model.runModel).not.toHaveBeenCalled();
  });

  it('cuts the coin out as a transparent PNG cropped to it', async () => {
    const replies = await repliesTo(cutOutRequest);

    expect(replies.slice(0, 2)).toEqual([
      {
        kind: 'progress',
        progress: { stage: 'download', loaded: 50, total: 100 },
      },
      { kind: 'progress', progress: { stage: 'analyze' } },
    ]);
    const last = replies[2];
    expect(last.kind).toBe('cut-out');
    if (last.kind !== 'cut-out') return;
    expect(last.cutout.blob.type).toBe('image/png');
    expect(last.cutout.mode).toBe('ellipse');
    expect(last.cutout.fillRatio).toBeGreaterThan(0.9);
    // A disc of radius 12.5 in 64 spans 16 of the photo's 40 columns and 8 of its 20 rows, heightened to the grid's 4:3.
    expect(last.cutout.width).toBeGreaterThanOrEqual(15);
    expect(last.cutout.width).toBeLessThanOrEqual(18);
    expect(last.cutout.height).toBe(Math.round((last.cutout.width * 3) / 4));
    expect(encoded[0].width).toBe(last.cutout.width);
    expect(encoded[0].data.length).toBe(
      last.cutout.width * last.cutout.height * 4,
    );
  });

  it('leaves a clear margin of the given share of the object’s longer side all round it, in the grid’s 4:3', async () => {
    const tight = await repliesTo(cutOutRequest);
    const roomy = await repliesTo({ ...cutOutRequest, margin: 0.25 });

    const [before, after] = [tight[2], roomy[2]];
    if (before.kind !== 'cut-out' || after.kind !== 'cut-out') {
      throw new Error('expected two cut-outs');
    }
    const pad = Math.round(
      Math.max(before.cutout.width, before.cutout.height) * 0.25,
    );
    // The disc is wider than tall, so its longer side is the tight cut-out's width.
    expect(after.cutout.width).toBe(before.cutout.width + 2 * pad);
    expect(after.cutout.height).toBe(Math.round((after.cutout.width * 3) / 4));
    // The first row of the roomy PNG is all margin: nothing in it shows.
    const firstRow = encoded[1].data.slice(0, after.cutout.width * 4);
    expect(
      firstRow.filter((_, index) => index % 4 === 3).every((a) => a === 0),
    ).toBe(true);
  });

  describe('a photo that is a cut-out already', () => {
    // Transparent all over but a 10 x 4 block at (12, 6): the cut-out's own outline.
    const keptBlock = (width: number, height: number) => {
      const pixels = new Uint8ClampedArray(width * height * 4);
      for (let y = 6; y < 10; y += 1) {
        for (let x = 12; x < 22; x += 1) {
          pixels.set([90, 80, 70, 255], (y * width + x) * 4);
        }
      }
      return pixels;
    };

    it('keeps its own outline, gives it the margin and the grid’s 4:3, and never runs the model', async () => {
      photoPixels = keptBlock;

      const replies = await repliesTo({ ...cutOutRequest, margin: 0.2 });

      expect(model.loadModel).not.toHaveBeenCalled();
      expect(model.runModel).not.toHaveBeenCalled();
      expect(replies).toHaveLength(1);
      const [last] = replies;
      if (last.kind !== 'cut-out') throw new Error('expected a cut-out');
      // Its longer side 10, so 2 pixels of margin all round the 10 x 4 block make 14 x 8, heightened to 14 x 11.
      expect(last.cutout).toMatchObject({
        width: 14,
        height: 11,
        mode: 'kept',
        fillRatio: 0,
      });
      const alphas = Array.from(encoded[0].data).filter(
        (_, index) => index % 4 === 3,
      );
      expect(alphas.filter((a) => a === 255)).toHaveLength(40);
      expect(alphas.slice(0, 14).every((a) => a === 0)).toBe(true);
      // Centred: the block's first pixel lands 2 columns in and 3 rows down.
      expect(
        Array.from(encoded[0].data.slice((3 * 14 + 2) * 4, (3 * 14 + 3) * 4)),
      ).toEqual([90, 80, 70, 255]);
    });

    it('counts a single see-through pixel as a cut-out already', async () => {
      photoPixels = (width, height) => {
        const pixels = new Uint8ClampedArray(width * height * 4).fill(200);
        pixels[3] = 0;
        return pixels;
      };

      const [last] = await repliesTo(cutOutRequest);

      expect(model.runModel).not.toHaveBeenCalled();
      expect(last).toMatchObject({ kind: 'cut-out', cutout: { mode: 'kept' } });
    });

    it('answers no-object when nothing of it shows at all', async () => {
      photoPixels = (width, height) =>
        new Uint8ClampedArray(width * height * 4);

      expect(await repliesTo(cutOutRequest)).toEqual([{ kind: 'no-object' }]);
      expect(model.runModel).not.toHaveBeenCalled();
    });
  });

  it('decodes upright, at the photo size capped by maxSide, and once more at the model size', async () => {
    const createImageBitmap = vi.fn(async () => ({
      width: 4000,
      height: 3000,
      close: bitmap.close,
    }));
    vi.stubGlobal('createImageBitmap', createImageBitmap);

    await repliesTo({ ...cutOutRequest, maxSide: 20 });

    expect(createImageBitmap).toHaveBeenCalledWith(cutOutRequest.file, {
      imageOrientation: 'from-image',
    });
    expect(drawn).toEqual([
      { from: [0, 0, 4000, 3000], to: [0, 0, 20, 15], smoothing: 'high' },
      {
        from: [0, 0, 4000, 3000],
        to: [0, 0, MODEL_SIZE, MODEL_SIZE],
        smoothing: 'high',
      },
    ]);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it('never shrinks by more than half in one step where the browser would skip pixels', async () => {
    smoothsItself = false;
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 4000, height: 3000, close: bitmap.close })),
    );

    await repliesTo({ ...cutOutRequest, maxSide: 20 });

    const shrinks = drawn.map(({ from, to }) =>
      Math.max(from[2] / to[2], from[3] / to[3]),
    );
    expect(Math.max(...shrinks)).toBeLessThanOrEqual(2);
    expect(drawn.map(({ to }) => to)).toEqual(
      expect.arrayContaining([
        [0, 0, 20, 15],
        [0, 0, MODEL_SIZE, MODEL_SIZE],
      ]),
    );
  });

  it('feeds the model the photo stretched to its square input', async () => {
    await repliesTo(cutOutRequest);

    const [, input] = model.runModel.mock.calls[0] as [
      Uint8Array,
      Float32Array,
    ];
    expect(input).toHaveLength(3 * MODEL_SIZE * MODEL_SIZE);
  });

  it('falls back to the model mask when the object is not a clean ellipse', async () => {
    const square = new Float32Array(MODEL_SIZE * MODEL_SIZE);
    for (let y = 12; y < 50; y += 1)
      square.fill(1, y * MODEL_SIZE + 12, y * MODEL_SIZE + 50);
    model.runModel.mockResolvedValue(square);

    const replies = await repliesTo(cutOutRequest);

    const last = replies.at(-1)!;
    expect(last.kind === 'cut-out' && last.cutout.mode).toBe('mask');
  });

  it('respects a stricter minimum fill ratio', async () => {
    const replies = await repliesTo({ ...cutOutRequest, minFillRatio: 1.01 });

    const last = replies.at(-1)!;
    expect(last.kind === 'cut-out' && last.cutout.mode).toBe('mask');
  });

  it('answers no-object when the model finds nothing', async () => {
    model.runModel.mockResolvedValue(new Float32Array(MODEL_SIZE * MODEL_SIZE));

    const replies = await repliesTo(cutOutRequest);

    expect(replies.at(-1)).toEqual({ kind: 'no-object' });
  });

  it('answers failed, with the reason, when a step throws', async () => {
    model.loadModel.mockRejectedValue(new Error('HTTP 404'));

    const replies = await repliesTo(cutOutRequest);

    expect(replies).toEqual([{ kind: 'failed', message: 'Error: HTTP 404' }]);
  });

  it('closes the decoded photo even when drawing it fails', async () => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          throw new Error('no canvas');
        }
      },
    );

    const replies = await repliesTo(cutOutRequest);

    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(replies).toEqual([{ kind: 'failed', message: 'Error: no canvas' }]);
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

    const replies = await repliesTo(cutOutRequest);

    expect(replies).toEqual([
      {
        kind: 'failed',
        message: 'InvalidStateError: The source image could not be decoded.',
      },
    ]);
    expect(model.loadModel).not.toHaveBeenCalled();
  });

  describe('cropping to the object', () => {
    const cropRequest = {
      kind: 'crop-to-object' as const,
      file: new Blob(['webp'], { type: 'image/webp' }),
      modelUrl: cutOutRequest.modelUrl,
      maxSide: 2048,
      minFillRatio: cutOutRequest.minFillRatio,
      margin: 0,
    };
    // Transparent all over but a 10 x 4 block at (12, 6): a stored cut-out.
    const keptBlock = (width: number, height: number) => {
      const pixels = new Uint8ClampedArray(width * height * 4);
      for (let y = 6; y < 10; y += 1) {
        for (let x = 12; x < 22; x += 1) {
          pixels.set([90, 80, 70, 255], (y * width + x) * 4);
        }
      }
      return pixels;
    };

    it('crops a cut-out to its own outline in the grid’s frame, never running the model', async () => {
      photoPixels = keptBlock;

      const replies = await repliesTo(cropRequest);

      expect(model.loadModel).not.toHaveBeenCalled();
      // The 10 x 4 block heightened to 10 x 8 (4:3 rounded), about its centre: from (12, 4).
      expect(replies).toHaveLength(1);
      expect(replies[0]).toMatchObject({
        kind: 'cropped',
        crop: { width: 10, height: 8, transparent: true },
      });
      const [image] = encoded;
      expect(image).toMatchObject({ width: 10, height: 8 });
      // Rows 4 and 5 are above the block, see-through; row 6 is its top edge.
      expect(image.data[3]).toBe(0);
      expect(Array.from(image.data.slice(2 * 10 * 4, 2 * 10 * 4 + 4))).toEqual([
        90, 80, 70, 255,
      ]);
    });

    it('grows the crop by the margin asked for', async () => {
      photoPixels = keptBlock;

      const [reply] = await repliesTo({ ...cropRequest, margin: 0.2 });

      // 2 pixels all round make 14 x 8, heightened to 14 x 11.
      expect(reply).toMatchObject({
        kind: 'cropped',
        crop: { width: 14, height: 11 },
      });
    });

    it('asks the model where the object of an opaque photo is, and keeps its colours opaque', async () => {
      const replies = await repliesTo(cropRequest);

      expect(model.runModel).toHaveBeenCalledOnce();
      expect(replies.slice(0, 2)).toEqual([
        {
          kind: 'progress',
          progress: { stage: 'download', loaded: 50, total: 100 },
        },
        { kind: 'progress', progress: { stage: 'analyze' } },
      ]);
      const last = replies[2];
      if (last.kind !== 'cropped') throw new Error('expected a crop');
      expect(last.crop.transparent).toBe(false);
      // The disc's mask, grown to the grid's 4:3, a crop of the 40 x 20 photo.
      expect(last.crop.width).toBeLessThan(40);
      expect(last.crop.height).toBeLessThan(20);
      expect(last.crop.width / last.crop.height).toBeCloseTo(4 / 3, 1);
      expect(encoded[0].data.every((value) => value === 200)).toBe(true);
    });

    // The two used to frame one photo differently (#910): another margin, another outline, no aspect for the cut-out.
    it('frames the photo exactly as its cut-out does, where that frame fits inside it', async () => {
      const cropped = (await repliesTo({ ...cropRequest, margin: 0.08 })).at(
        -1,
      );
      const cut = (await repliesTo({ ...cutOutRequest, margin: 0.08 })).at(-1);

      if (cropped?.kind !== 'cropped' || cut?.kind !== 'cut-out') {
        throw new Error('expected a crop and a cut-out');
      }
      expect({
        width: cropped.crop.width,
        height: cropped.crop.height,
      }).toEqual({
        width: cut.cutout.width,
        height: cut.cutout.height,
      });
    });

    it('frames the object by the outline its cut-out shows, the fitted ellipse included', async () => {
      // A lone square: the ellipse fitted to it is wider than the square's own mask.
      const square = new Float32Array(MODEL_SIZE * MODEL_SIZE);
      for (let y = 20; y < 44; y += 1)
        square.fill(1, y * MODEL_SIZE + 20, y * MODEL_SIZE + 44);
      model.runModel.mockResolvedValue(square);

      const asEllipse = { minFillRatio: 0 };
      const cropped = (await repliesTo({ ...cropRequest, ...asEllipse })).at(
        -1,
      );
      const cut = (await repliesTo({ ...cutOutRequest, ...asEllipse })).at(-1);

      if (cropped?.kind !== 'cropped' || cut?.kind !== 'cut-out') {
        throw new Error('expected a crop and a cut-out');
      }
      expect(cut.cutout.mode).toBe('ellipse');
      expect(cropped.crop.width).toBe(cut.cutout.width);
      expect(cropped.crop.height).toBe(cut.cutout.height);
    });

    // Opaque all over but one see-through corner pixel: a cut-out as wide as its photo.
    const filledCutout = (width: number, height: number) => {
      const pixels = new Uint8ClampedArray(width * height * 4).fill(200);
      pixels[3] = 0;
      return pixels;
    };

    it('widens a square cut-out to the grid’s 4:3 with transparency', async () => {
      photoPixels = filledCutout;
      vi.mocked(createImageBitmap).mockResolvedValue({
        ...bitmap,
        width: 30,
        height: 30,
      });

      const replies = await repliesTo(cropRequest);

      expect(replies).toMatchObject([
        {
          kind: 'cropped',
          crop: { width: 40, height: 30, transparent: true },
        },
      ]);
      const [image] = encoded;
      const alphaOfRow15 = Array.from(
        { length: 40 },
        (_, x) => image.data[(15 * 40 + x) * 4 + 3],
      );
      expect(alphaOfRow15).toEqual([
        ...Array<number>(5).fill(0),
        ...Array<number>(30).fill(200),
        ...Array<number>(5).fill(0),
      ]);
    });

    it('answers already-framed for an opaque photo its object fills, whatever its shape', async () => {
      model.runModel.mockResolvedValue(discPrediction(30));

      const replies = await repliesTo({ ...cropRequest, margin: 0.1 });

      expect(replies.at(-1)).toEqual({ kind: 'already-framed' });
      expect(encoded).toEqual([]);
    });

    it('answers already-framed for a cut-out that fills a 4:3 frame', async () => {
      photoPixels = filledCutout;
      vi.mocked(createImageBitmap).mockResolvedValue({
        ...bitmap,
        width: 40,
        height: 30,
      });

      expect(await repliesTo(cropRequest)).toEqual([
        { kind: 'already-framed' },
      ]);
      expect(encoded).toEqual([]);
    });

    it('answers no-object for a cut-out with nothing showing, without the model', async () => {
      photoPixels = (width, height) =>
        new Uint8ClampedArray(width * height * 4);

      expect(await repliesTo(cropRequest)).toEqual([{ kind: 'no-object' }]);
      expect(model.runModel).not.toHaveBeenCalled();
    });

    it('answers no-object when the model finds nothing in an opaque photo', async () => {
      model.runModel.mockResolvedValue(discPrediction(0));

      const replies = await repliesTo(cropRequest);

      expect(replies.at(-1)).toEqual({ kind: 'no-object' });
    });

    it('answers failed with the reason when the model cannot load', async () => {
      model.loadModel.mockRejectedValue(new Error('offline'));

      expect(await repliesTo(cropRequest)).toEqual([
        { kind: 'failed', message: 'Error: offline' },
      ]);
    });
  });
});
