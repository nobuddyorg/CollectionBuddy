import { describe, expect, it } from 'vitest';

import { analyzeMask, type MaskAnalysis } from './objectMask';
import {
  cropWithAlpha,
  cutoutAlpha,
  fitWithin,
  opaqueBounds,
  ownTransparency,
} from './cutoutImage';

describe('fitWithin', () => {
  it('scales a large landscape photo so its width is the cap', () => {
    expect(fitWithin({ width: 4000, height: 3000 }, 2000)).toEqual({
      width: 2000,
      height: 1500,
    });
  });

  it('scales a large portrait photo so its height is the cap', () => {
    expect(fitWithin({ width: 2252, height: 4000 }, 2048)).toEqual({
      width: 1153,
      height: 2048,
    });
  });

  it('never scales a small photo up', () => {
    expect(fitWithin({ width: 800, height: 600 }, 2048)).toEqual({
      width: 800,
      height: 600,
    });
  });

  it('keeps at least one pixel on a very thin side', () => {
    expect(fitWithin({ width: 10000, height: 1 }, 100)).toEqual({
      width: 100,
      height: 1,
    });
  });
});

const size = { width: 3, height: 1 };

function analysisWith(fillRatio: number): MaskAnalysis {
  return {
    mask: Uint8Array.from([0, 1, 1]),
    ellipse: {
      centerX: 1.5,
      centerY: 0.5,
      radiusX: 1.5,
      radiusY: 0.5,
      angle: 0,
    },
    fillRatio,
  };
}

describe('cutoutAlpha', () => {
  it('uses the ellipse when the fill ratio reaches the minimum', () => {
    const { alpha, mode } = cutoutAlpha({
      analysis: analysisWith(0.9),
      size,
      minFillRatio: 0.9,
    });

    expect(mode).toBe('ellipse');
    expect(Array.from(alpha)).toEqual([201, 255, 201]);
  });

  it('falls back to the cleaned mask below the minimum', () => {
    const { mode } = cutoutAlpha({
      analysis: analysisWith(0.89),
      size,
      minFillRatio: 0.9,
    });

    expect(mode).toBe('mask');
  });

  // A medal: the ellipse its moments describe overlaps it by 0.968, and leaves the suspension loop out.
  it('keeps a loop on a round item at the threshold cut-outs ship with', () => {
    const medal = { width: 100, height: 120 };
    const pixels = medal.width * medal.height;
    const alpha = Uint8Array.from({ length: pixels }, (_, index) => {
      const x = (index % medal.width) + 0.5 - 50;
      const y = Math.floor(index / medal.width) + 0.5 - 68;
      const onLoop = Math.hypot(x, y + 43) <= 5;
      return onLoop || Math.hypot(x, y) <= 40 ? 255 : 0;
    });
    const analysis = analyzeMask({
      alpha,
      pixels: new Uint8Array(pixels * 4),
      ...medal,
    })!;

    const cutout = cutoutAlpha({ analysis, size: medal, minFillRatio: 0.985 });

    expect(cutout.mode).toBe('mask');
    expect(cutout.alpha[25 * medal.width + 50]).toBe(255);
  });

  // Each value is how many of the pixel's nine neighbourhood cells are object, out of 9.
  it('makes the mask opaque inside and soft over one pixel at its edge', () => {
    const mask = new Uint8Array(5 * 5);
    for (let y = 1; y < 4; y += 1) mask.fill(1, y * 5 + 1, y * 5 + 4);

    const { alpha } = cutoutAlpha({
      analysis: { ...analysisWith(0), mask },
      size: { width: 5, height: 5 },
      minFillRatio: 0.9,
    });

    const ninths = (hits: number) => Math.round((hits * 255) / 9);
    expect(Array.from(alpha)).toEqual(
      [
        [1, 2, 3, 2, 1],
        [2, 4, 6, 4, 2],
        [3, 6, 9, 6, 3],
        [2, 4, 6, 4, 2],
        [1, 2, 3, 2, 1],
      ]
        .flat()
        .map(ninths),
    );
  });

  // Worked by hand: only (2,0) and (0,1) are object, so a wrap across a row end would add a hit.
  it('counts nothing past the left or right edge, nor from the next row', () => {
    const mask = Uint8Array.from([0, 0, 1, 1, 0, 0]);

    const { alpha } = cutoutAlpha({
      analysis: { ...analysisWith(0), mask },
      size: { width: 3, height: 2 },
      minFillRatio: 0.9,
    });

    const ninths = (hits: number) => Math.round((hits * 255) / 9);
    expect(Array.from(alpha)).toEqual([1, 2, 1, 1, 2, 1].map(ninths));
  });
});

describe('opaqueBounds', () => {
  it('is the tightest box around every pixel with any opacity', () => {
    const alpha = [0, 0, 0, 0, 0, 0, 9, 0, 0, 1, 0, 0];

    expect(opaqueBounds(alpha, { width: 4, height: 3 })).toEqual({
      x: 1,
      y: 1,
      width: 2,
      height: 2,
    });
  });

  it('reaches the last row and column', () => {
    const alpha = [0, 0, 0, 5];

    expect(opaqueBounds(alpha, { width: 2, height: 2 })).toEqual({
      x: 1,
      y: 1,
      width: 1,
      height: 1,
    });
  });

  it('is one row high for opacity only in the first row', () => {
    expect(opaqueBounds([0, 7, 0, 0], { width: 2, height: 2 })).toEqual({
      x: 1,
      y: 0,
      width: 1,
      height: 1,
    });
  });

  it('is one column wide for opacity only in the first column', () => {
    expect(opaqueBounds([0, 0, 7, 0], { width: 2, height: 2 })).toEqual({
      x: 0,
      y: 1,
      width: 1,
      height: 1,
    });
  });

  it('keeps the whole frame when nothing is opaque', () => {
    expect(opaqueBounds([0, 0, 0, 0], { width: 2, height: 2 })).toEqual({
      x: 0,
      y: 0,
      width: 2,
      height: 2,
    });
  });
});

describe('cropWithAlpha', () => {
  // The pixel at alpha 100 lies outside the object, so it shows its opaque neighbour's colour, not its own.
  it("copies the original photo's colours inside the box and takes the cut-out's alpha", () => {
    const pixels = [
      1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255, 13, 14, 15,
      255, 16, 17, 18, 255,
    ];
    const alpha = [0, 0, 0, 0, 100, 200];

    const cropped = cropWithAlpha({
      pixels,
      alpha,
      size: { width: 3, height: 2 },
      box: { x: 1, y: 1, width: 2, height: 1 },
    });

    expect(Array.from(cropped)).toEqual([16, 17, 18, 100, 16, 17, 18, 200]);
  });

  it('walks every row and column of a box set into the photo', () => {
    // A 3x3 photo whose red channel numbers its pixels 0-8.
    const pixels = Array.from({ length: 9 }, (_, index) => [
      index,
      0,
      0,
      255,
    ]).flat();

    const cropped = cropWithAlpha({
      pixels,
      alpha: Array.from({ length: 9 }, () => 255),
      size: { width: 3, height: 3 },
      box: { x: 1, y: 1, width: 2, height: 2 },
    });

    expect(Array.from(cropped).filter((_, index) => index % 4 === 0)).toEqual([
      4, 5, 7, 8,
    ]);
  });

  it('keeps its own colour where a half-transparent pixel has no opaque neighbour', () => {
    const cropped = cropWithAlpha({
      pixels: [250, 240, 230, 255],
      alpha: [100],
      size: { width: 1, height: 1 },
      box: { x: 0, y: 0, width: 1, height: 1 },
    });

    expect(Array.from(cropped)).toEqual([250, 240, 230, 100]);
  });

  it('never makes a pixel more opaque than the photo already was', () => {
    const cropped = cropWithAlpha({
      pixels: [1, 2, 3, 50],
      alpha: [255],
      size: { width: 1, height: 1 },
      box: { x: 0, y: 0, width: 1, height: 1 },
    });

    expect(Array.from(cropped)).toEqual([1, 2, 3, 50]);
  });
});

describe('cropWithAlpha past the photo’s edge', () => {
  // A 2x2 photo, red numbering its pixels 1-4, cropped with a one-pixel margin all round.
  const pixels = [1, 2, 3, 4].flatMap((red) => [red, 0, 0, 255]);

  it('leaves the margin beyond every edge transparent, and the photo where it was', () => {
    const cropped = cropWithAlpha({
      pixels,
      alpha: [255, 255, 255, 255],
      size: { width: 2, height: 2 },
      box: { x: -1, y: -1, width: 4, height: 4 },
    });

    const reds = Array.from(cropped).filter((_, index) => index % 4 === 0);
    const alphas = Array.from(cropped).filter((_, index) => index % 4 === 3);
    expect(reds).toEqual([0, 0, 0, 0, 0, 1, 2, 0, 0, 3, 4, 0, 0, 0, 0, 0]);
    expect(alphas).toEqual([
      0, 0, 0, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 0, 0, 0,
    ]);
  });

  // One past each edge alone: a column past the right reads no pixel of the next row, a row past the bottom none at all.
  it.each([
    ['left', { x: -1, y: 0, width: 1, height: 1 }],
    ['right', { x: 2, y: 0, width: 1, height: 1 }],
    ['top', { x: 0, y: -1, width: 1, height: 1 }],
    ['bottom', { x: 0, y: 2, width: 1, height: 1 }],
  ])('is fully transparent just past the %s edge', (_edge, box) => {
    const cropped = cropWithAlpha({
      pixels,
      alpha: [255, 255, 255, 255],
      size: { width: 2, height: 2 },
      box,
    });

    expect(Array.from(cropped)).toEqual([0, 0, 0, 0]);
  });
});

describe('cropWithAlpha at the rim outside the object', () => {
  const whole = (width: number, height: number) => ({
    x: 0,
    y: 0,
    width,
    height,
  });
  const photo = (colours: Array<[number, number, number]>) =>
    colours.flatMap((colour) => [...colour, 255]);

  // The centre is outside the object (alpha under 128); two opaque corners touch it.
  it('shows the mean colour of the opaque pixels around it, not the background it lies on', () => {
    const pixels = photo([
      [10, 20, 30],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [99, 99, 99],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [30, 40, 50],
    ]);
    const alpha = [255, 0, 0, 0, 100, 0, 0, 0, 255];

    const cropped = cropWithAlpha({
      pixels,
      alpha,
      size: { width: 3, height: 3 },
      box: whole(3, 3),
    });

    expect(Array.from(cropped.slice(16, 20))).toEqual([20, 30, 40, 100]);
  });

  it.each([
    [127, [7, 8, 9]],
    [128, [99, 99, 99]],
  ])('at alpha %d, takes %j', (centre, colour) => {
    const pixels = photo([
      [0, 0, 0],
      [99, 99, 99],
      [7, 8, 9],
    ]);

    const cropped = cropWithAlpha({
      pixels,
      alpha: [0, centre, 255],
      size: { width: 3, height: 1 },
      box: whole(3, 1),
    });

    expect(Array.from(cropped.slice(4, 7))).toEqual(colour);
  });

  it('keeps the photo colour of a pixel no one sees', () => {
    const cropped = cropWithAlpha({
      pixels: photo([
        [1, 2, 3],
        [4, 5, 6],
      ]),
      alpha: [0, 255],
      size: { width: 2, height: 1 },
      box: whole(2, 1),
    });

    expect(Array.from(cropped.slice(0, 4))).toEqual([1, 2, 3, 0]);
  });

  // The row end's next index is the row below's start, and the row start's previous one is the row above's end.
  it.each([
    ['the start of the next row', 2, 3],
    ['the end of the row above', 3, 2],
  ])('does not take %s for a neighbour', (_where, rim, wrapped) => {
    const colours: Array<[number, number, number]> = Array.from(
      { length: 6 },
      () => [50, 50, 50],
    );
    colours[wrapped] = [200, 0, 0];
    const alpha = [0, 0, 0, 0, 0, 0];
    alpha[rim] = 100;
    alpha[wrapped] = 255;

    const cropped = cropWithAlpha({
      pixels: photo(colours),
      alpha,
      size: { width: 3, height: 2 },
      box: whole(3, 2),
    });

    expect(Array.from(cropped.slice(rim * 4, rim * 4 + 3))).toEqual([
      50, 50, 50,
    ]);
  });
});

describe('ownTransparency', () => {
  it('reads each pixel’s alpha out of RGBA where one pixel is fully see-through', () => {
    const pixels = new Uint8ClampedArray([
      9, 9, 9, 255, 9, 9, 9, 0, 9, 9, 9, 40,
    ]);
    expect(Array.from(ownTransparency(pixels)!)).toEqual([255, 0, 40]);
  });

  it('calls a photo without a fully see-through pixel opaque, however faint its alpha', () => {
    const pixels = new Uint8ClampedArray([9, 9, 9, 255, 9, 9, 9, 1]);
    expect(ownTransparency(pixels)).toBeNull();
  });
});
