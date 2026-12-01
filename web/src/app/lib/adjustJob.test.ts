import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { adjustOffscreen, drawAdjusted } from './adjustJob';
import { UNADJUSTED } from './photoAdjustment';
import type { ContextOfSize } from './rotationJob';

const PHOTO = { width: 2, height: 1 };
const BRIGHTER = { ...UNADJUSTED, brightness: 150 };

class FakeImageData {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number,
  ) {}
}

/** Records what a 2D context is asked to do; `getImageData` answers with `pixels`. */
function fakeContext(pixels: number[]) {
  return {
    canvas: { convertToBlob: vi.fn(async () => new Blob(['png'])) },
    drawImage: vi.fn(),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(pixels) })),
    putImageData: vi.fn(),
  };
}

type FakeContext = ReturnType<typeof fakeContext>;

/** Hands out `contexts` in turn, recording the size each was asked for. */
function contextsOf(...contexts: (FakeContext | null)[]) {
  const sizes: { width: number; height: number }[] = [];
  const contextOfSize = ((size) => {
    sizes.push(size);
    return contexts.shift() ?? null;
  }) as ContextOfSize<CanvasRenderingContext2D>;
  return { sizes, contextOfSize };
}

const photo = { ...PHOTO } as unknown as CanvasImageSource & typeof PHOTO;
const OPAQUE = [100, 20, 0, 255, 40, 60, 80, 255];

beforeEach(() => {
  vi.stubGlobal('ImageData', FakeImageData);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('drawAdjusted', () => {
  it('puts the adjusted pixels on a canvas of the photo’s own size', () => {
    const target = fakeContext([]);
    const { sizes, contextOfSize } = contextsOf(fakeContext(OPAQUE), target);

    const { canvas, transparent } = drawAdjusted(photo, {
      adjustment: BRIGHTER,
      contextOfSize,
    });

    expect(sizes).toEqual([PHOTO, PHOTO]);
    const [image, x, y] = target.putImageData.mock.calls[0] as [
      FakeImageData,
      number,
      number,
    ];
    expect(image).toMatchObject({ width: 2, height: 1 });
    expect(Array.from(image.data)).toEqual([150, 30, 0, 255, 60, 90, 120, 255]);
    expect([x, y]).toEqual([0, 0]);
    expect(canvas).toBe(target.canvas);
    expect(transparent).toBe(false);
  });

  it('keeps a cut-out see-through', () => {
    const { contextOfSize } = contextsOf(
      fakeContext([100, 20, 0, 0, 40, 60, 80, 255]),
      fakeContext([]),
    );

    expect(
      drawAdjusted(photo, { adjustment: BRIGHTER, contextOfSize }).transparent,
    ).toBe(true);
  });

  it('fails plainly where the browser has no 2D canvas for the result', () => {
    const { contextOfSize } = contextsOf(fakeContext(OPAQUE), null);

    expect(() =>
      drawAdjusted(photo, { adjustment: BRIGHTER, contextOfSize }),
    ).toThrow('This browser has no 2D canvas to draw on');
  });
});

describe('on an OffscreenCanvas', () => {
  const bitmap = { ...PHOTO, close: vi.fn() };
  let contexts: FakeContext[] = [];

  beforeEach(() => {
    bitmap.close.mockClear();
    contexts = [fakeContext(OPAQUE), fakeContext([])];
    const handed = [...contexts];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          return handed.shift();
        }
      },
    );
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => bitmap),
    );
  });

  it('adjusts the decoded photo as PNG, and releases its bitmap', async () => {
    const file = new Blob(['stored']);

    const result = await adjustOffscreen({
      kind: 'adjust',
      file,
      adjustment: BRIGHTER,
    });

    expect(createImageBitmap).toHaveBeenCalledWith(file);
    const [image] = contexts[1].putImageData.mock.calls[0] as [FakeImageData];
    expect(Array.from(image.data).slice(0, 4)).toEqual([150, 30, 0, 255]);
    expect(contexts[1].canvas.convertToBlob).toHaveBeenCalledWith({
      type: 'image/png',
    });
    expect(await result.blob.text()).toBe('png');
    expect(result.transparent).toBe(false);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it('still releases the bitmap when the adjustment fails', async () => {
    contexts[1].canvas.convertToBlob.mockRejectedValue(new Error('no memory'));

    await expect(
      adjustOffscreen({
        kind: 'adjust',
        file: new Blob(['stored']),
        adjustment: BRIGHTER,
      }),
    ).rejects.toThrow('no memory');
    expect(bitmap.close).toHaveBeenCalledOnce();
  });
});
