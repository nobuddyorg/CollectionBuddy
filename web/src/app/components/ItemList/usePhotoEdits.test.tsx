// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastConfirmWrapper } from '../providers.test-support';
import { applied, openedOn } from './editSession';
import type { ImageEntry } from './types';
import { shownPhotoOf, usePhotoEdits } from './usePhotoEdits';

const downloadImageObject = vi.hoisted(() => vi.fn());
vi.mock('../../data/images', () => ({ downloadImageObject }));
const inspectForRotation = vi.hoisted(() => vi.fn());
vi.mock('../../lib/photoRotation', () => ({ inspectForRotation }));

const image: ImageEntry = {
  id: 'image-1',
  pathFull: 'user/item/photo.webp',
  urlFull: 'https://example.test/photo.webp',
};
const stored = new Blob(['stored'], { type: 'image/webp' });
const step = new File(['step'], 'step.png', { type: 'image/png' });

beforeEach(() => {
  window.localStorage.setItem('lang', 'en');
  downloadImageObject.mockReset();
  downloadImageObject.mockResolvedValue({ data: stored, error: null });
  inspectForRotation.mockReset();
  inspectForRotation.mockReturnValue(new Promise(() => {}));
});

describe('shownPhotoOf', () => {
  it('shows the stored photo by its signed URL without a session, or with one unchanged', () => {
    const stored = { key: image.pathFull, url: image.urlFull };

    expect(shownPhotoOf(image, { kind: 'closed' })).toEqual(stored);
    expect(shownPhotoOf(image, { kind: 'reading', image })).toEqual(stored);
    expect(
      shownPhotoOf(image, {
        kind: 'open',
        image,
        session: openedOn(new Blob(['stored'])),
        saving: false,
      }),
    ).toEqual(stored);
  });

  it('shows a changed session’s photo from memory, keyed by its step', () => {
    const session = applied(openedOn(stored), { file: step });

    expect(
      shownPhotoOf(image, { kind: 'open', image, session, saving: false }),
    ).toEqual({ key: `${image.pathFull}#1`, blob: step });
  });

  it('has no URL yet for a photo not signed yet', () => {
    expect(
      shownPhotoOf({ ...image, urlFull: undefined }, { kind: 'closed' }),
    ).toEqual({ key: image.pathFull, url: '' });
  });
});

describe('usePhotoEdits', () => {
  function renderEdits() {
    return renderHook(
      () => usePhotoEdits({ current: image, onSave: vi.fn(async () => true) }),
      { wrapper: ToastConfirmWrapper },
    );
  }

  it('starts no edit without an open session to start it on', () => {
    const { result } = renderEdits();

    act(() => result.current.tools.rotate(image));
    act(() => result.current.tools.adjust(image));
    act(() =>
      result.current.tools.cropByHand(image, { width: 10, height: 10 }),
    );

    expect(result.current.toolOpen).toBe(false);
    expect(inspectForRotation).not.toHaveBeenCalled();
  });

  it('starts an edit on the session’s photo once the session is open', async () => {
    const { result } = renderEdits();
    await act(() => result.current.session.start(image));

    act(() => result.current.tools.rotate(image));

    expect(result.current.toolOpen).toBe(true);
    expect(inspectForRotation).toHaveBeenCalledWith(stored);
  });
});
