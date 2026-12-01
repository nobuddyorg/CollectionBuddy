// @vitest-environment jsdom
import { act, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PhotoUpload } from '../../data/photoType';
import { UNADJUSTED, type Adjustment } from '../../lib/photoAdjustment';
import { ToastWrapper } from '../providers.test-support';
import type { ImageEntry } from './types';
import {
  canSaveAdjustment,
  useAdjustDraft,
  type AdjustDraft,
} from './useAdjustDraft';

const downloadImageObject = vi.hoisted(() => vi.fn());
vi.mock('../../data/images', () => ({ downloadImageObject }));
const adjustPhoto = vi.hoisted(() =>
  vi.fn<(file: Blob, adjustment: Adjustment) => Promise<PhotoUpload>>(),
);
vi.mock('../../lib/photoAdjust', () => ({ adjustPhoto }));

const image: ImageEntry = {
  id: 'image-1',
  pathFull: 'user/item/photo.webp',
  urlFull: 'https://example.test/photo.webp',
};
const source = new Blob(['stored'], { type: 'image/webp' });
const adjusted: PhotoUpload = {
  file: new File(['png'], 'adjusted.png', { type: 'image/png' }),
  encoding: 'opaque',
};

function renderDraft(
  onSave: (image: ImageEntry, photo: PhotoUpload) => Promise<void> = vi.fn(
    async () => {},
  ),
) {
  const hook = renderHook(() => useAdjustDraft(onSave), {
    wrapper: ToastWrapper,
  });
  return { ...hook, onSave };
}

function opened(onSave?: () => Promise<void>) {
  const rendered = renderDraft(onSave);
  act(() => rendered.result.current.start(image));
  return rendered;
}

const adjusting = (draft: AdjustDraft) => {
  if (draft.kind !== 'adjusting') throw new Error('Expected a draft');
  return draft;
};

beforeEach(() => {
  window.localStorage.setItem('lang', 'en');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  downloadImageObject.mockReset();
  downloadImageObject.mockResolvedValue({ data: source, error: null });
  adjustPhoto.mockReset();
  adjustPhoto.mockResolvedValue(adjusted);
  return () => vi.restoreAllMocks();
});

describe('canSaveAdjustment', () => {
  const draft = {
    kind: 'adjusting',
    image,
    adjustment: { ...UNADJUSTED, contrast: 120 },
    saving: false,
  } as const;

  it('holds once a slider has moved', () => {
    expect(canSaveAdjustment(draft)).toBe(true);
  });

  it('fails for an untouched panel, one already saving, and a closed one', () => {
    expect(canSaveAdjustment({ ...draft, adjustment: UNADJUSTED })).toBe(false);
    expect(canSaveAdjustment({ ...draft, saving: true })).toBe(false);
    expect(canSaveAdjustment({ kind: 'closed' })).toBe(false);
  });
});

describe('useAdjustDraft', () => {
  it('starts closed, and opens on a photo untouched', () => {
    const { result } = renderDraft();
    expect(result.current.draft).toEqual({ kind: 'closed' });

    act(() => result.current.start(image));

    expect(result.current.draft).toEqual({
      kind: 'adjusting',
      image,
      adjustment: UNADJUSTED,
      saving: false,
    });
  });

  it('moves one slider at a time, inside its reach', () => {
    const { result } = opened();

    act(() => result.current.set('brightness', 130));
    act(() => result.current.set('saturation', 999));

    expect(adjusting(result.current.draft).adjustment).toEqual({
      brightness: 130,
      contrast: 100,
      saturation: 200,
    });
  });

  it('resets every slider', () => {
    const { result } = opened();
    act(() => result.current.set('contrast', 70));

    act(() => result.current.reset());

    expect(adjusting(result.current.draft).adjustment).toEqual(UNADJUSTED);
  });

  it('moves nothing while closed', () => {
    const { result } = renderDraft();

    act(() => result.current.set('brightness', 130));

    expect(result.current.draft).toEqual({ kind: 'closed' });
  });

  it('cancels to closed, saving nothing', () => {
    const { result, onSave } = opened();
    act(() => result.current.set('brightness', 130));

    act(() => result.current.cancel());

    expect(result.current.draft).toEqual({ kind: 'closed' });
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves the stored photo with the adjustment baked in, then closes', async () => {
    const { result, onSave } = opened();
    act(() => result.current.set('brightness', 130));

    await act(() => result.current.save());

    expect(downloadImageObject).toHaveBeenCalledWith('user/item/photo.webp');
    expect(adjustPhoto).toHaveBeenCalledWith(source, {
      brightness: 130,
      contrast: 100,
      saturation: 100,
    });
    expect(onSave).toHaveBeenCalledExactlyOnceWith(image, adjusted);
    expect(result.current.draft).toEqual({ kind: 'closed' });
  });

  it('saves nothing for an untouched panel', async () => {
    const { result, onSave } = opened();

    await act(() => result.current.save());

    expect(downloadImageObject).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
    expect(result.current.draft.kind).toBe('adjusting');
  });

  it('holds its sliders while saving, and saves once', async () => {
    let finish!: () => void;
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { result } = opened(onSave);
    act(() => result.current.set('contrast', 120));

    let saved!: Promise<void>;
    act(() => {
      saved = result.current.save();
    });
    expect(adjusting(result.current.draft).saving).toBe(true);
    act(() => result.current.set('contrast', 60));
    act(() => result.current.reset());
    await act(() => result.current.save());

    expect(adjusting(result.current.draft).adjustment.contrast).toBe(120);
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    await act(async () => {
      finish();
      await saved;
    });
    expect(result.current.draft).toEqual({ kind: 'closed' });
  });

  it('closes and says so when the stored photo cannot be loaded', async () => {
    downloadImageObject.mockResolvedValue({
      data: null,
      error: new Error('Object not found'),
    });
    const { result, onSave } = opened();
    act(() => result.current.set('brightness', 130));

    await act(() => result.current.save());

    expect(adjustPhoto).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
    expect(result.current.draft).toEqual({ kind: 'closed' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This photo could not be loaded to adjust it. Please try again.',
    );
    expect(console.error).toHaveBeenCalledWith(
      'adjust photo',
      new Error('Object not found'),
    );
  });

  it('closes and says so when the adjustment fails, the original unchanged', async () => {
    adjustPhoto.mockRejectedValue(new Error('No canvas'));
    const { result, onSave } = opened();
    act(() => result.current.set('saturation', 0));

    await act(() => result.current.save());

    expect(onSave).not.toHaveBeenCalled();
    expect(result.current.draft).toEqual({ kind: 'closed' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This photo could not be adjusted. The original is unchanged; please try again.',
    );
    expect(console.error).toHaveBeenCalledWith(
      'adjust photo',
      new Error('No canvas'),
    );
  });
});
