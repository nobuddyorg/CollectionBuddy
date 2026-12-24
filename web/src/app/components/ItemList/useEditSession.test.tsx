// @vitest-environment jsdom
import { act, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PhotoUpload } from '../../data/photoType';
import { ToastConfirmWrapper } from '../providers.test-support';
import { openedOn } from './editSession';
import type { ImageEntry } from './types';
import {
  canSaveSession,
  isDirty,
  useEditSession,
  type SessionState,
} from './useEditSession';

const downloadImageObject = vi.hoisted(() => vi.fn());
vi.mock('../../data/images', () => ({ downloadImageObject }));

const image: ImageEntry = {
  id: 'image-1',
  pathFull: 'user/item/photo.webp',
  urlFull: 'https://example.test/photo.webp',
};
const stored = new Blob(['stored'], { type: 'image/webp' });
const step: PhotoUpload = {
  file: new File(['step'], 'step.png', { type: 'image/png' }),
  encoding: 'transparent',
};

function renderSession(
  onSave = vi.fn<(image: ImageEntry, photo: PhotoUpload) => Promise<boolean>>(
    async () => true,
  ),
) {
  const hook = renderHook(() => useEditSession(onSave), {
    wrapper: ToastConfirmWrapper,
  });
  return { ...hook, onSave };
}

async function opened(onSave?: Parameters<typeof renderSession>[0]) {
  const rendered = renderSession(onSave);
  await act(() => rendered.result.current.start(image));
  return rendered;
}

const openState = (state: SessionState) => {
  if (state.kind !== 'open') throw new Error(`Expected open: ${state.kind}`);
  return state;
};

beforeEach(() => {
  window.localStorage.setItem('lang', 'en');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  downloadImageObject.mockReset();
  downloadImageObject.mockResolvedValue({ data: stored, error: null });
  return () => vi.restoreAllMocks();
});

describe('isDirty and canSaveSession', () => {
  const open = {
    kind: 'open',
    image,
    session: {
      ...openedOn(stored),
      steps: [{ blob: stored, encoding: 'opaque', key: 1 }],
      made: 1,
    },
    saving: false,
  } as const satisfies SessionState;

  it('hold once an edit is applied', () => {
    expect(isDirty(open)).toBe(true);
    expect(canSaveSession(open)).toBe(true);
  });

  it('do not hold for an unchanged, a reading or a closed session', () => {
    const unchanged = { ...open, session: openedOn(stored) };
    for (const state of [
      unchanged,
      { kind: 'reading', image },
      { kind: 'closed' },
    ] satisfies SessionState[]) {
      expect(isDirty(state)).toBe(false);
      expect(canSaveSession(state)).toBe(false);
    }
  });

  it('cannot save twice, though the edits are still there', () => {
    const saving = { ...open, saving: true };
    expect(isDirty(saving)).toBe(true);
    expect(canSaveSession(saving)).toBe(false);
  });
});

describe('useEditSession', () => {
  it('starts closed, reads the stored photo once, then opens on it', async () => {
    const { result } = renderSession();
    expect(result.current.state).toEqual({ kind: 'closed' });

    let started!: Promise<void>;
    act(() => {
      started = result.current.start(image);
    });
    expect(result.current.state).toEqual({ kind: 'reading', image });
    await act(() => started);

    expect(downloadImageObject).toHaveBeenCalledExactlyOnceWith(image.pathFull);
    expect(result.current.state).toEqual({
      kind: 'open',
      image,
      session: openedOn(stored),
      saving: false,
    });
  });

  it('closes and says so when the stored photo cannot be read', async () => {
    downloadImageObject.mockResolvedValue({
      data: null,
      error: new Error('offline'),
    });

    const { result } = await opened();

    expect(result.current.state).toEqual({ kind: 'closed' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This photo could not be loaded to edit it. Please try again.',
    );
    expect(console.error).toHaveBeenCalledWith(
      'load photo for editing',
      new Error('offline'),
    );
  });

  // storage-js rejects, instead of answering, when the bytes stop halfway or the request runs out of time.
  it('closes and says so when the stored photo stops arriving', async () => {
    downloadImageObject.mockRejectedValue(
      new DOMException('timed out', 'TimeoutError'),
    );

    const { result } = await opened();

    expect(result.current.state).toEqual({ kind: 'closed' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This photo could not be loaded to edit it. Please try again.',
    );
  });

  it('drops a read, or its failure, that lands after the session was left', async () => {
    let read!: (value: unknown) => void;
    downloadImageObject.mockReturnValue(
      new Promise((resolve) => {
        read = resolve;
      }),
    );
    const { result } = renderSession();
    let started!: Promise<void>;
    act(() => {
      started = result.current.start(image);
    });

    await act(() => result.current.leave());
    await act(async () => {
      read({ data: null, error: new Error('late') });
      await started;
    });

    expect(result.current.state).toEqual({ kind: 'closed' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps a read for a left session out of the one opened after it', async () => {
    const reads: ((value: unknown) => void)[] = [];
    downloadImageObject.mockImplementation(
      () => new Promise((resolve) => reads.push(resolve)),
    );
    const { result } = renderSession();
    let first!: Promise<void>;
    act(() => {
      first = result.current.start(image);
    });
    await act(() => result.current.leave());
    act(() => {
      void result.current.start({ ...image, id: 'image-2' });
    });

    await act(async () => {
      reads[0]({ data: stored, error: null });
      await first;
    });

    expect(result.current.state).toEqual({
      kind: 'reading',
      image: { ...image, id: 'image-2' },
    });
  });

  it('applies and undoes edits on the open session', async () => {
    const { result } = await opened();

    act(() => result.current.apply(step));
    expect(openState(result.current.state).session.steps).toHaveLength(1);
    act(() => result.current.undo());

    expect(openState(result.current.state).session.steps).toEqual([]);
  });

  it('changes nothing while closed', () => {
    const { result } = renderSession();

    act(() => result.current.apply(step));
    act(() => result.current.undo());

    expect(result.current.state).toEqual({ kind: 'closed' });
  });

  it('saves the session’s photo once, holding every change meanwhile, then closes', async () => {
    let finish!: (stored: boolean) => void;
    const onSave = vi.fn<
      (image: ImageEntry, photo: PhotoUpload) => Promise<boolean>
    >(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    );
    const { result } = await opened(onSave);
    act(() => result.current.apply(step));

    let saved!: Promise<void>;
    act(() => {
      saved = result.current.save();
    });
    expect(openState(result.current.state).saving).toBe(true);
    act(() => result.current.undo());
    act(() => result.current.apply(step));
    await act(() => result.current.save());
    expect(await act(() => result.current.leave())).toBe(false);

    expect(openState(result.current.state).session.steps).toHaveLength(1);
    expect(onSave).toHaveBeenCalledOnce();
    const [savedImage, upload] = onSave.mock.calls[0];
    expect(savedImage).toBe(image);
    expect(upload.encoding).toBe('transparent');
    expect(await upload.file.text()).toBe('step');
    await act(async () => {
      finish(true);
      await saved;
    });
    expect(result.current.state).toEqual({ kind: 'closed' });
  });

  it('saves nothing without an edit', async () => {
    const { result, onSave } = await opened();

    await act(() => result.current.save());

    expect(onSave).not.toHaveBeenCalled();
    expect(result.current.state.kind).toBe('open');
  });

  it('keeps the edits, free to change or save again, when the photo was not stored', async () => {
    const { result } = await opened(vi.fn(async () => false));
    act(() => result.current.apply(step));
    const edited = result.current.state;

    await act(() => result.current.save());

    expect(result.current.state).toEqual(edited);
    expect(canSaveSession(result.current.state)).toBe(true);
  });

  it('keeps the edits when the save throws, and passes the error on', async () => {
    const { result } = await opened(
      vi.fn(async () => {
        throw new Error('Lost');
      }),
    );
    act(() => result.current.apply(step));

    let saved!: Promise<void>;
    await act(async () => {
      saved = result.current.save();
      await saved.catch(() => {});
    });

    await expect(saved).rejects.toThrow('Lost');
    expect(canSaveSession(result.current.state)).toBe(true);
  });

  it('leaves a session started meanwhile alone when the save fails', async () => {
    let finish!: (stored: boolean) => void;
    const { result } = await opened(
      vi.fn(
        () =>
          new Promise<boolean>((resolve) => {
            finish = resolve;
          }),
      ),
    );
    act(() => result.current.apply(step));
    act(() => void result.current.save());
    downloadImageObject.mockReturnValue(new Promise(() => {}));
    act(() => void result.current.start(image));

    await act(async () => finish(false));

    expect(result.current.state).toEqual({ kind: 'reading', image });
  });

  it('leaves an unchanged session without asking', async () => {
    const { result } = await opened();

    expect(await act(() => result.current.leave())).toBe(true);

    expect(result.current.state).toEqual({ kind: 'closed' });
    expect(screen.queryByTestId('confirm-accept')).not.toBeInTheDocument();
  });

  it('asks before throwing edits away, and stays when told not to', async () => {
    const { result } = await opened();
    act(() => result.current.apply(step));

    let left!: Promise<boolean>;
    act(() => {
      left = result.current.leave();
    });
    expect(
      await screen.findByText('Discard your unsaved changes to this photo?'),
    ).toBeInTheDocument();
    await act(async () => screen.getByTestId('confirm-cancel').click());

    expect(await left).toBe(false);
    expect(result.current.state.kind).toBe('open');
  });

  it('throws edits away once told to', async () => {
    const { result, onSave } = await opened();
    act(() => result.current.apply(step));

    let left!: Promise<boolean>;
    act(() => {
      left = result.current.leave();
    });
    await act(async () =>
      (await screen.findByTestId('confirm-accept')).click(),
    );

    expect(await left).toBe(true);
    expect(result.current.state).toEqual({ kind: 'closed' });
    expect(onSave).not.toHaveBeenCalled();
  });
});
