// @vitest-environment jsdom
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PhotoUpload } from '../../data/photoType';
import type { PhotoInspection } from '../../lib/photoRotation';
import { ToastWrapper } from '../providers.test-support';
import type { ImageEntry } from './types';
import {
  canApply,
  straighteningOf,
  useRotationDraft,
  type RotationDraft,
} from './useRotationDraft';

const inspectForRotation = vi.hoisted(() =>
  vi.fn<(file: Blob) => Promise<PhotoInspection>>(),
);
const rotatePhoto = vi.hoisted(() =>
  vi.fn<(file: Blob, degrees: number) => Promise<PhotoUpload>>(),
);
vi.mock('../../lib/photoRotation', () => ({ inspectForRotation, rotatePhoto }));

const image: ImageEntry = {
  id: 'image-1',
  pathFull: 'user/item/photo.webp',
  urlFull: 'https://example.test/photo.webp',
};
const source = new Blob(['stored'], { type: 'image/webp' });
const CUT_OUT: PhotoInspection = {
  transparent: true,
  straightening: { kind: 'straighten', degrees: -3.5 },
};

const rotated: PhotoUpload = {
  file: new File(['png'], 'rotated.png', { type: 'image/png' }),
  encoding: 'transparent',
};

function renderDraft(onApply: (photo: PhotoUpload) => void = vi.fn()) {
  const hook = renderHook(() => useRotationDraft(onApply), {
    wrapper: ToastWrapper,
  });
  return { ...hook, onApply };
}

/** A rotation that waits until the test lets it finish. */
function pendingRotation() {
  let finish!: (photo: PhotoUpload) => void;
  rotatePhoto.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  return (photo: PhotoUpload) => finish(photo);
}

function editing(draft: RotationDraft) {
  if (draft.kind !== 'editing') throw new Error('Expected a draft');
  return draft;
}

async function opened(onApply?: (photo: PhotoUpload) => void) {
  const rendered = renderDraft(onApply);
  await act(() => rendered.result.current.start(image, source));
  return rendered;
}

beforeEach(() => {
  window.localStorage.setItem('lang', 'en');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  rotatePhoto.mockReset();
  rotatePhoto.mockResolvedValue(rotated);
  inspectForRotation.mockReset();
  inspectForRotation.mockResolvedValue(CUT_OUT);
  return () => vi.restoreAllMocks();
});

describe('useRotationDraft', () => {
  it('starts closed', () => {
    expect(renderDraft().result.current.draft).toEqual({ kind: 'closed' });
  });

  it('opens unturned at once, and is ready to apply once the session’s photo is inspected', async () => {
    const { result } = renderDraft();
    let started!: Promise<void>;
    act(() => {
      started = result.current.start(image, source);
    });
    expect(result.current.draft).toEqual({
      kind: 'editing',
      image,
      rotation: { quarterTurns: 0, angle: 0 },
      inspection: { kind: 'reading' },
      applying: false,
    });

    await act(() => started);

    expect(inspectForRotation).toHaveBeenCalledWith(source);
    expect(editing(result.current.draft).inspection).toEqual({
      kind: 'ready',
      source,
      inspection: CUT_OUT,
    });
  });

  it('closes and says so when the photo cannot be inspected', async () => {
    inspectForRotation.mockRejectedValue(new Error('Undecodable'));
    const { result } = await opened();

    expect(result.current.draft).toEqual({ kind: 'closed' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This photo could not be rotated.',
    );
    expect(console.error).toHaveBeenCalledWith(
      'inspect photo for rotation',
      new Error('Undecodable'),
    );
  });

  it('drops a photo read for a rotation cancelled meanwhile', async () => {
    let finish!: (inspection: PhotoInspection) => void;
    inspectForRotation.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result } = renderDraft();
    let started!: Promise<void>;
    act(() => {
      started = result.current.start(image, source);
    });
    act(() => result.current.cancel());

    await act(async () => {
      finish(CUT_OUT);
      await started;
    });

    expect(result.current.draft).toEqual({ kind: 'closed' });
  });

  it('keeps a photo read for a cancelled rotation out of the one opened after it', async () => {
    const answers: ((inspection: PhotoInspection) => void)[] = [];
    inspectForRotation.mockImplementation(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    const { result } = renderDraft();
    let first!: Promise<void>;
    act(() => {
      first = result.current.start(image, source);
    });
    act(() => result.current.cancel());
    act(() => {
      void result.current.start({ ...image, id: 'image-2' }, source);
    });
    await waitFor(() => expect(answers).toHaveLength(2));

    await act(async () => {
      answers[0](CUT_OUT);
      await first;
    });

    expect(editing(result.current.draft).image.id).toBe('image-2');
    expect(editing(result.current.draft).inspection.kind).toBe('reading');
  });

  it('reports nothing for a failure of a rotation cancelled meanwhile', async () => {
    let fail!: (error: Error) => void;
    inspectForRotation.mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    const { result } = renderDraft();
    let started!: Promise<void>;
    act(() => {
      started = result.current.start(image, source);
    });
    act(() => result.current.cancel());

    await act(async () => {
      fail(new Error('Undecodable'));
      await started;
    });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps a newer rotation’s reading from an older one landing late', async () => {
    const answers: ((inspection: PhotoInspection) => void)[] = [];
    inspectForRotation.mockImplementation(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    const { result } = renderDraft();
    let first!: Promise<void>;
    act(() => {
      first = result.current.start(image, source);
    });
    let second!: Promise<void>;
    act(() => {
      second = result.current.start({ ...image, id: 'image-2' }, source);
    });
    await waitFor(() => expect(answers).toHaveLength(2));

    await act(async () => {
      answers[0](CUT_OUT);
      await first;
    });
    expect(editing(result.current.draft).inspection.kind).toBe('reading');

    await act(async () => {
      answers[1](CUT_OUT);
      await second;
    });
    expect(editing(result.current.draft).image.id).toBe('image-2');
    expect(editing(result.current.draft).inspection.kind).toBe('ready');
  });

  it('adds quarter turns either way and keeps the free angle', async () => {
    const { result } = await opened();

    act(() => result.current.setAngle(12.5));
    act(() => result.current.turn(-1));

    expect(editing(result.current.draft).rotation).toEqual({
      quarterTurns: 3,
      angle: 12.5,
    });

    act(() => result.current.turn(1));
    act(() => result.current.turn(1));
    expect(editing(result.current.draft).rotation.quarterTurns).toBe(1);
  });

  it('resets every turn at once', async () => {
    const { result } = await opened();
    act(() => result.current.turn(1));
    act(() => result.current.setAngle(-7));

    act(() => result.current.reset());

    expect(editing(result.current.draft).rotation).toEqual({
      quarterTurns: 0,
      angle: 0,
    });
  });

  it('ignores turns once closed', () => {
    const { result } = renderDraft();

    act(() => result.current.turn(1));
    act(() => result.current.setAngle(3));
    act(() => result.current.reset());

    expect(result.current.draft).toEqual({ kind: 'closed' });
  });

  it('turns the photo it read by the one turn the quarter turns and the angle add up to, hands it on as a step, then closes', async () => {
    const { result, onApply } = await opened();
    act(() => result.current.turn(-1));
    act(() => result.current.setAngle(2.5));

    await act(() => result.current.apply());

    expect(rotatePhoto).toHaveBeenCalledExactlyOnceWith(source, 272.5);
    expect(onApply).toHaveBeenCalledExactlyOnceWith(rotated);
    expect(result.current.draft).toEqual({ kind: 'closed' });
  });

  it('says it is applying while the turn is on its way, and turns once', async () => {
    const finish = pendingRotation();
    const { result, onApply } = await opened();
    act(() => result.current.turn(1));

    let applying!: Promise<void>;
    act(() => {
      applying = result.current.apply();
    });
    expect(editing(result.current.draft).applying).toBe(true);
    await act(() => result.current.apply());
    expect(rotatePhoto).toHaveBeenCalledOnce();

    await act(async () => {
      finish(rotated);
      await applying;
    });
    expect(onApply).toHaveBeenCalledOnce();
    expect(result.current.draft).toEqual({ kind: 'closed' });
  });

  it('drops a turn that lands after Cancel, leaving a newer rotation open', async () => {
    const finish = pendingRotation();
    const { result, onApply } = await opened();
    act(() => result.current.turn(1));
    let applying!: Promise<void>;
    act(() => {
      applying = result.current.apply();
    });

    act(() => result.current.cancel());
    act(() => {
      void result.current.start(image, source);
    });
    await act(async () => {
      finish(rotated);
      await applying;
    });

    expect(onApply).not.toHaveBeenCalled();
    expect(result.current.draft.kind).toBe('editing');
  });

  it('closes and says so when the turn fails, the photo unchanged', async () => {
    rotatePhoto.mockRejectedValue(new Error('No canvas'));
    const { result, onApply } = await opened();
    act(() => result.current.turn(1));

    await act(() => result.current.apply());

    expect(onApply).not.toHaveBeenCalled();
    expect(result.current.draft).toEqual({ kind: 'closed' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This photo could not be rotated.',
    );
    expect(console.error).toHaveBeenCalledWith(
      'rotate image',
      new Error('No canvas'),
    );
  });

  it('applies nothing while unturned', async () => {
    const { result, onApply } = await opened();

    await act(() => result.current.apply());

    expect(rotatePhoto).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
    expect(result.current.draft.kind).toBe('editing');
  });
});

describe('canApply', () => {
  const ready = {
    kind: 'editing',
    image,
    rotation: { quarterTurns: 1, angle: 0 },
    inspection: { kind: 'ready', source, inspection: CUT_OUT },
    applying: false,
  } as const;

  it('applies a turned photo once it is read', () => {
    expect(canApply(ready)).toBe(true);
  });

  it('does not apply while closed, reading, applying or unturned', () => {
    expect(canApply({ kind: 'closed' })).toBe(false);
    expect(canApply({ ...ready, inspection: { kind: 'reading' } })).toBe(false);
    expect(canApply({ ...ready, applying: true })).toBe(false);
    expect(
      canApply({ ...ready, rotation: { quarterTurns: 0, angle: 0 } }),
    ).toBe(false);
  });
});

describe('straighteningOf', () => {
  const draft = {
    kind: 'editing',
    image,
    rotation: { quarterTurns: 0, angle: 0 },
    applying: false,
  } as const;

  it('offers what the inspection found once the photo is read', () => {
    expect(
      straighteningOf({
        ...draft,
        inspection: { kind: 'ready', source, inspection: CUT_OUT },
      }),
    ).toEqual({ kind: 'straighten', degrees: -3.5 });
  });

  it('offers nothing while the photo is read', () => {
    expect(
      straighteningOf({ ...draft, inspection: { kind: 'reading' } }),
    ).toEqual({ kind: 'none' });
  });
});
