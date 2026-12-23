import { describe, expect, it } from 'vitest';

import { contextFor, drawScaled } from './downscale';
import type { Dimensions } from './photoDimensions';

const photo = { name: 'photo' } as unknown as ImageBitmap;

/** Contexts that record what is drawn on each canvas; only a browser that filters by itself has `imageSmoothingQuality`. */
function recordingCanvases({ smoothsItself }: { smoothsItself: boolean }) {
  const made: (Dimensions & { drawn: unknown[][]; quality: unknown })[] = [];
  const contextOfSize = (size: Dimensions) => {
    const canvas = { ...size, drawn: [] as unknown[][], quality: undefined };
    made.push(canvas);
    const context = {
      canvas,
      ...(smoothsItself && { imageSmoothingQuality: 'low' }),
      drawImage: (...args: unknown[]) => {
        canvas.drawn.push(args);
        canvas.quality = (
          context as { imageSmoothingQuality?: undefined }
        ).imageSmoothingQuality;
      },
    };
    return context as unknown as OffscreenCanvasRenderingContext2D;
  };
  return { made, contextOfSize };
}

/** Draws `box` of the photo into `to` and returns every canvas made: the target first, then each step between. */
function drawnBy(
  smoothsItself: boolean,
  {
    box,
    to,
  }: Record<
    'box' | 'to',
    { x: number; y: number; width: number; height: number }
  >,
) {
  const { made, contextOfSize } = recordingCanvases({ smoothsItself });
  drawScaled(contextOfSize({ width: to.width, height: to.height }), {
    source: photo,
    box,
    to,
    contextOfSize,
  });
  return made;
}

const whole = (width: number, height: number) => ({
  x: 0,
  y: 0,
  width,
  height,
});

describe('drawScaled', () => {
  it('leaves the shrinking to a browser that filters: one draw, at high quality', () => {
    const [target, ...steps] = drawnBy(true, {
      box: { x: 500, y: 0, width: 3000, height: 3000 },
      to: { x: 3, y: 4, width: 224, height: 200 },
    });

    expect(steps).toEqual([]);
    expect(target.drawn).toEqual([[photo, 500, 0, 3000, 3000, 3, 4, 224, 200]]);
    expect(target.quality).toBe('high');
  });

  // Firefox: a bare bilinear filter reads four pixels per target pixel, and skips the rest of a phone photo.
  it('halves step by step elsewhere, until under twice the target', () => {
    const [target, first, second, ...more] = drawnBy(false, {
      box: { x: 500, y: 20, width: 1000, height: 1000 },
      to: { x: 0, y: 0, width: 224, height: 224 },
    });

    expect(more).toEqual([]);
    expect(first).toMatchObject({ width: 500, height: 500 });
    expect(first.drawn).toEqual([[photo, 500, 20, 1000, 1000, 0, 0, 500, 500]]);
    expect(second).toMatchObject({ width: 250, height: 250 });
    expect(second.drawn).toEqual([[first, 0, 0, 500, 500, 0, 0, 250, 250]]);
    expect(target.drawn).toEqual([[second, 0, 0, 250, 250, 0, 0, 224, 224]]);
    expect(target.quality).toBeUndefined();
  });

  it('halves a side of exactly twice the target, and rounds an odd one up', () => {
    const [target, half, ...more] = drawnBy(false, {
      box: whole(201, 200),
      to: whole(100, 100),
    });

    expect(more).toEqual([]);
    expect(half).toMatchObject({ width: 101, height: 100 });
    expect(target.drawn).toEqual([[half, 0, 0, 101, 100, 0, 0, 100, 100]]);
  });

  it('halves only the side that is too long, as for a panorama', () => {
    const wide = drawnBy(false, { box: whole(400, 150), to: whole(100, 100) });
    const tall = drawnBy(false, { box: whole(150, 400), to: whole(100, 100) });

    expect(wide.slice(1).map(({ width, height }) => [width, height])).toEqual([
      [200, 150],
      [100, 150],
    ]);
    expect(tall.slice(1).map(({ width, height }) => [width, height])).toEqual([
      [150, 200],
      [150, 100],
    ]);
  });

  it('draws a photo under twice the target directly', () => {
    const made = drawnBy(false, { box: whole(199, 199), to: whole(100, 100) });

    expect(made).toHaveLength(1);
    expect(made[0].drawn).toEqual([[photo, 0, 0, 199, 199, 0, 0, 100, 100]]);
  });
});

describe('contextFor', () => {
  it('hands over the context, or fails where the browser has no 2D canvas', () => {
    const context = {} as OffscreenCanvasRenderingContext2D;

    expect(contextFor(whole(1, 1), () => context)).toBe(context);
    expect(() => contextFor(whole(1, 1), () => null)).toThrow(
      'This browser has no 2D canvas to draw on',
    );
  });
});
