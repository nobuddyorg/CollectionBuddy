// @vitest-environment jsdom
import { act, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PhotoUpload } from '../../data/photoType';
import { UNADJUSTED, type Adjustment } from '../../lib/photoAdjustment';
import { ToastWrapper } from '../providers.test-support';
import type { ImageEntry } from './types';
import {
  canApplyAdjustment,
  useAdjustDraft,
  type AdjustDraft,
} from './useAdjustDraft';

const adjustPhoto = vi.hoisted(() =>
  vi.fn<(file: Blob, adjustment: Adjustment) => Promise<PhotoUpload>>(),
);
vi.mock('../../lib/photoAdjust', () => ({ adjustPhoto }));

const image: ImageEntry = {
  id: 'image-1',
  pathFull: 'user/item/photo.webp',
  urlFull: 'https://example.test/photo.webp',
};
const source = new Blob(['session'], { type: 'image/png' });
const adjusted: PhotoUpload = {
  file: new File(['png'], 'adjusted.png', { type: 'image/png' }),
  encoding: 'opaque',
};

function renderDraft(onApply: (photo: PhotoUpload) => void = vi.fn()) {
  const hook = renderHook(() => useAdjustDraft(onApply), {
    wrapper: ToastWrapper,
  });
  return { ...hook, onApply };
}

function opened(onApply?: (photo: PhotoUpload) => void) {
  const rendered = renderDraft(onApply);
  act(() => rendered.result.current.start(image, source));
  return rendered;
}

const adjusting = (draft: AdjustDraft) => {
  if (draft.kind !== 'adjusting') throw new Error('Expected a draft');
  return draft;
};

/** An adjustment that waits until the test lets it finish. */
function pendingAdjustment() {
  let finish!: (photo: PhotoUpload) => void;
  adjustPhoto.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  return (photo: PhotoUpload) => finish(photo);
}

beforeEach(() => {
  window.localStorage.setItem('lang', 'en');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  adjustPhoto.mockReset();
  adjustPhoto.mockResolvedValue(adjusted);
  return () => vi.restoreAllMocks();
});

describe('canApplyAdjustment', () => {
  const draft = {
    kind: 'adjusting',
    image,
    source,
    adjustment: { ...UNADJUSTED, contrast: 120 },
    applying: false,
  } as const;

  it('holds once a slider has moved', () => {
    expect(canApplyAdjustment(draft)).toBe(true);
  });

  it('fails for an untouched panel, one already applying, and a closed one', () => {
    expect(canApplyAdjustment({ ...draft, adjustment: UNADJUSTED })).toBe(
      false,
    );
    expect(canApplyAdjustment({ ...draft, applying: true })).toBe(false);
    expect(canApplyAdjustment({ kind: 'closed' })).toBe(false);
  });
});

describe('useAdjustDraft', () => {
  it('starts closed, and opens on the session’s photo untouched', () => {
    const { result } = renderDraft();
    expect(result.current.draft).toEqual({ kind: 'closed' });

    act(() => result.current.start(image, source));

    expect(result.current.draft).toEqual({
      kind: 'adjusting',
      image,
      source,
      adjustment: UNADJUSTED,
      applying: false,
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

  it('cancels to closed, applying nothing', () => {
    const { result, onApply } = opened();
    act(() => result.current.set('brightness', 130));

    act(() => result.current.cancel());

    expect(result.current.draft).toEqual({ kind: 'closed' });
    expect(onApply).not.toHaveBeenCalled();
  });

  it('bakes the sliders into the session’s photo and hands it on as a step, then closes', async () => {
    const { result, onApply } = opened();
    act(() => result.current.set('brightness', 130));

    await act(() => result.current.apply());

    expect(adjustPhoto).toHaveBeenCalledWith(source, {
      brightness: 130,
      contrast: 100,
      saturation: 100,
    });
    expect(onApply).toHaveBeenCalledExactlyOnceWith(adjusted);
    expect(result.current.draft).toEqual({ kind: 'closed' });
  });

  it('applies nothing for an untouched panel', async () => {
    const { result, onApply } = opened();

    await act(() => result.current.apply());

    expect(adjustPhoto).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
    expect(result.current.draft.kind).toBe('adjusting');
  });

  it('holds its sliders while applying, and applies once', async () => {
    const finish = pendingAdjustment();
    const { result, onApply } = opened();
    act(() => result.current.set('contrast', 120));

    let applied!: Promise<void>;
    act(() => {
      applied = result.current.apply();
    });
    expect(adjusting(result.current.draft).applying).toBe(true);
    act(() => result.current.set('contrast', 60));
    act(() => result.current.reset());
    await act(() => result.current.apply());

    expect(adjusting(result.current.draft).adjustment.contrast).toBe(120);
    expect(adjustPhoto).toHaveBeenCalledOnce();
    await act(async () => {
      finish(adjusted);
      await applied;
    });
    expect(onApply).toHaveBeenCalledOnce();
    expect(result.current.draft).toEqual({ kind: 'closed' });
  });

  it('drops a result that lands after Cancel, leaving a newer draft open', async () => {
    const finish = pendingAdjustment();
    const { result, onApply } = opened();
    act(() => result.current.set('brightness', 130));
    let applied!: Promise<void>;
    act(() => {
      applied = result.current.apply();
    });

    act(() => result.current.cancel());
    act(() => result.current.start(image, source));
    await act(async () => {
      finish(adjusted);
      await applied;
    });

    expect(onApply).not.toHaveBeenCalled();
    expect(result.current.draft.kind).toBe('adjusting');
  });

  it('closes and says so when the adjustment fails, the photo unchanged', async () => {
    adjustPhoto.mockRejectedValue(new Error('No canvas'));
    const { result, onApply } = opened();
    act(() => result.current.set('saturation', 0));

    await act(() => result.current.apply());

    expect(onApply).not.toHaveBeenCalled();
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
