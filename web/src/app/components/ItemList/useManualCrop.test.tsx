// @vitest-environment jsdom
import { act, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PhotoUpload } from '../../data/photoType';
import { ToastWrapper } from '../providers.test-support';
import type { ImageEntry } from './types';
import { useManualCrop, type ManualCrop } from './useManualCrop';

const cropPhotoToFrame = vi.hoisted(() => vi.fn());
vi.mock('../../lib/photoFrameCrop', () => ({ cropPhotoToFrame }));

const image: ImageEntry = {
  id: 'image-1',
  pathFull: 'user/item/photo.webp',
  urlFull: 'https://example.test/photo.webp',
};
const SIZE = { width: 1000, height: 600 };
const source = new Blob(['session'], { type: 'image/png' });
const cropped: PhotoUpload = {
  file: new File(['png'], 'cropped.png', { type: 'image/png' }),
  encoding: 'opaque',
};

type Framing = Extract<ManualCrop, { kind: 'framing' }>;
const framing = (crop: ManualCrop): Framing => {
  if (crop.kind !== 'framing')
    throw new Error(`expected framing: ${crop.kind}`);
  return crop;
};

function renderCrop(onApply = vi.fn<(photo: PhotoUpload) => void>()) {
  const hook = renderHook(() => useManualCrop(onApply), {
    wrapper: ToastWrapper,
  });
  act(() => hook.result.current.start(image, { size: SIZE, source }));
  return { ...hook, onApply };
}

/** A crop that waits until the test lets it finish. */
function pendingCrop() {
  let finish!: (photo: PhotoUpload) => void;
  cropPhotoToFrame.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  return (photo: PhotoUpload) => finish(photo);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.setItem('lang', 'en');
  cropPhotoToFrame.mockResolvedValue(cropped);
});

describe('useManualCrop', () => {
  it('is closed until started', () => {
    const { result } = renderHook(() => useManualCrop(vi.fn()), {
      wrapper: ToastWrapper,
    });

    expect(result.current.crop).toEqual({ kind: 'closed' });
  });

  // A crop made for the cover should show whole on the card's 4:3.
  it('starts on the photo it was opened on, locked to 4:3, centred', () => {
    const { result } = renderCrop();

    expect(result.current.crop).toEqual({
      kind: 'framing',
      image,
      source,
      size: SIZE,
      frame: { x: 140, y: 30, width: 720, height: 540 },
      locked: true,
      applying: false,
    });
  });

  it('moves the frame from where a drag began, not by each step on top of the last', () => {
    const { result } = renderCrop();
    const from = framing(result.current.crop).frame;

    act(() => result.current.move(from, { x: 10, y: 0 }));
    act(() => result.current.move(from, { x: 20, y: 0 }));

    expect(framing(result.current.crop).frame.x).toBe(160);
  });

  it('resizes from a corner, at 4:3 while locked', () => {
    const { result } = renderCrop();
    const from = framing(result.current.crop).frame;

    act(() =>
      result.current.resize(from, 'bottom-right', { x: -120, y: -500 }),
    );

    expect(framing(result.current.crop).frame).toEqual({
      x: 140,
      y: 30,
      width: 600,
      height: 450,
    });
  });

  it('resizes freely once the lock is off, and turning it on again shrinks the frame to 4:3', () => {
    const { result } = renderCrop();

    act(() => result.current.toggleLock());
    expect(framing(result.current.crop).locked).toBe(false);
    const from = framing(result.current.crop).frame;
    act(() => result.current.resize(from, 'bottom-right', { x: 0, y: -240 }));
    expect(framing(result.current.crop).frame).toEqual({
      x: 140,
      y: 30,
      width: 720,
      height: 300,
    });

    act(() => result.current.toggleLock());

    expect(framing(result.current.crop)).toMatchObject({
      locked: true,
      frame: { x: 300, y: 30, width: 400, height: 300 },
    });
  });

  it('cancels without touching the photo', () => {
    const { result, onApply } = renderCrop();

    act(() => result.current.cancel());

    expect(result.current.crop).toEqual({ kind: 'closed' });
    expect(cropPhotoToFrame).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('crops the session’s photo to the frame in whole pixels, and hands the crop on as a step', async () => {
    const { result, onApply } = renderCrop();
    const from = framing(result.current.crop).frame;
    act(() => result.current.move(from, { x: 0.4, y: -0.6 }));

    await act(() => result.current.apply());

    expect(cropPhotoToFrame).toHaveBeenCalledWith(source, {
      x: 140,
      y: 29,
      width: 720,
      height: 540,
    });
    expect(onApply).toHaveBeenCalledExactlyOnceWith(cropped);
    expect(result.current.crop).toEqual({ kind: 'closed' });
  });

  it('holds the frame still while applying, and applies only once', async () => {
    const finish = pendingCrop();
    const { result, onApply } = renderCrop();
    const from = framing(result.current.crop).frame;

    let applying!: Promise<void>;
    act(() => {
      applying = result.current.apply();
    });
    expect(framing(result.current.crop).applying).toBe(true);
    act(() => result.current.move(from, { x: 50, y: 0 }));
    act(() => result.current.toggleLock());
    await act(() => result.current.apply());

    expect(framing(result.current.crop)).toMatchObject({
      frame: from,
      locked: true,
    });
    expect(cropPhotoToFrame).toHaveBeenCalledOnce();
    await act(async () => {
      finish(cropped);
      await applying;
    });
    expect(onApply).toHaveBeenCalledOnce();
    expect(result.current.crop).toEqual({ kind: 'closed' });
  });

  it('drops a crop that lands after Cancel, leaving a newer frame open', async () => {
    const finish = pendingCrop();
    const { result, onApply } = renderCrop();
    let applying!: Promise<void>;
    act(() => {
      applying = result.current.apply();
    });

    act(() => result.current.cancel());
    act(() => result.current.start(image, { size: SIZE, source }));
    await act(async () => {
      finish(cropped);
      await applying;
    });

    expect(onApply).not.toHaveBeenCalled();
    expect(result.current.crop.kind).toBe('framing');
  });

  it('says so, and keeps the original, when the crop itself fails', async () => {
    cropPhotoToFrame.mockRejectedValue(new Error('no canvas'));
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const { result, onApply } = renderCrop();

    await act(() => result.current.apply());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This photo could not be cropped. The original is unchanged; please try again.',
    );
    expect(consoleError).toHaveBeenCalledWith(
      'crop photo',
      new Error('no canvas'),
    );
    expect(onApply).not.toHaveBeenCalled();
    expect(result.current.crop).toEqual({ kind: 'closed' });
    consoleError.mockRestore();
  });

  it('does nothing on Apply or a change while closed', async () => {
    const { result, onApply } = renderCrop();
    act(() => result.current.cancel());

    act(() => result.current.toggleLock());
    act(() =>
      result.current.move({ x: 0, y: 0, width: 1, height: 1 }, { x: 1, y: 1 }),
    );
    await act(() => result.current.apply());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    expect(result.current.crop).toEqual({ kind: 'closed' });
    expect(onApply).not.toHaveBeenCalled();
  });
});
