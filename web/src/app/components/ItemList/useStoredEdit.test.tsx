// @vitest-environment jsdom
import { act, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PhotoUpload } from '../../data/photoType';
import type {
  Crop,
  CropResult,
  Cutout,
  CutOutOptions,
} from '../../lib/backgroundRemoval';
import { ToastWrapper } from '../providers.test-support';
import type { ImageEntry } from './types';
import {
  stageOf,
  uploadOf,
  useStoredEdit,
  type StoredEdit,
} from './useStoredEdit';

class NoObjectFoundError extends Error {}
const cropToObject = vi.hoisted(() =>
  vi.fn<(file: Blob, options: CutOutOptions) => Promise<CropResult>>(),
);
const removeBackground = vi.hoisted(() =>
  vi.fn<(file: Blob, options: CutOutOptions) => Promise<Cutout>>(),
);
vi.mock('../BackgroundRemoval/load', () => ({
  loadBackgroundRemoval: async () => ({
    cropToObject,
    removeBackground,
    NoObjectFoundError,
  }),
}));

const image: ImageEntry = {
  id: 'image-1',
  pathFull: 'user/item/photo.webp',
  urlFull: 'https://example.test/photo.webp',
};
const source = new Blob(['session'], { type: 'image/png' });
const crop: Crop = {
  blob: new Blob(['png'], { type: 'image/png' }),
  width: 400,
  height: 300,
  transparent: false,
};

function renderDraft(onApply: (photo: PhotoUpload) => void = vi.fn()) {
  const hook = renderHook(() => useStoredEdit(onApply), {
    wrapper: ToastWrapper,
  });
  return { ...hook, onApply };
}

async function started() {
  const rendered = renderDraft();
  await act(() =>
    rendered.result.current.start(image, { tool: 'crop', source }),
  );
  return rendered;
}

const kindOf = (edit: StoredEdit) => edit.kind;

beforeEach(() => {
  window.localStorage.setItem('lang', 'en');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  cropToObject.mockReset();
  cropToObject.mockResolvedValue({ kind: 'cropped', crop });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('stageOf', () => {
  it('reads a download’s progress as a whole percent', () => {
    expect(stageOf({ stage: 'download', loaded: 30, total: 120 })).toEqual({
      kind: 'downloading',
      percent: 25,
    });
  });

  it('reads the model at work as working on the item', () => {
    expect(stageOf({ stage: 'analyze' })).toEqual({ kind: 'working' });
  });
});

describe('uploadOf', () => {
  it('uploads an opaque crop as an opaque PNG', async () => {
    const upload = uploadOf(crop);
    expect(upload.encoding).toBe('opaque');
    expect(upload.file.name).toBe('edited.png');
    expect(upload.file.type).toBe('image/png');
    expect(await upload.file.text()).toBe('png');
  });

  it('keeps a cut-out see-through', () => {
    expect(uploadOf({ ...crop, transparent: true }).encoding).toBe(
      'transparent',
    );
  });
});

describe('useCropDraft', () => {
  it('starts closed', () => {
    expect(renderDraft().result.current.edit).toEqual({ kind: 'closed' });
  });

  it('crops the session’s photo, follows the worker’s progress, then shows the crop', async () => {
    let report!: CutOutOptions['onProgress'];
    let finish!: (result: CropResult) => void;
    cropToObject.mockImplementation((_file, options) => {
      report = options.onProgress;
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    const { result } = renderDraft();

    let starting!: Promise<void>;
    act(() => {
      starting = result.current.start(image, { tool: 'crop', source });
    });
    expect(result.current.edit).toEqual({
      kind: 'working',
      tool: 'crop',
      image,
      stage: { kind: 'working' },
    });

    await vi.waitFor(() => expect(cropToObject).toHaveBeenCalled());
    expect(cropToObject.mock.calls[0][0]).toBe(source);
    act(() => report!({ stage: 'download', loaded: 1, total: 2 }));
    expect(result.current.edit).toMatchObject({
      stage: { kind: 'downloading', percent: 50 },
    });
    act(() => report!({ stage: 'analyze' }));
    expect(result.current.edit).toMatchObject({ stage: { kind: 'working' } });

    await act(async () => {
      finish({ kind: 'cropped', crop });
      await starting;
    });
    expect(result.current.edit).toEqual({
      kind: 'ready',
      tool: 'crop',
      image,
      edited: crop,
    });
  });

  it('says so when the photo is framed round its item already', async () => {
    cropToObject.mockResolvedValue({ kind: 'already-framed' });
    const { result } = await started();

    expect(result.current.edit).toEqual({
      kind: 'unchanged',
      tool: 'crop',
      image,
      reason: 'already-framed',
    });
  });

  it('says so when no item is found', async () => {
    cropToObject.mockRejectedValue(new NoObjectFoundError());
    const { result } = await started();

    expect(result.current.edit).toEqual({
      kind: 'unchanged',
      tool: 'crop',
      image,
      reason: 'no-object',
    });
  });

  it('closes and says so when the crop fails', async () => {
    cropToObject.mockRejectedValue(new Error('Model failed'));
    const { result } = await started();

    expect(result.current.edit).toEqual({ kind: 'closed' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This photo could not be cropped. The original is unchanged',
    );
    expect(console.error).toHaveBeenCalledWith(
      'edit photo',
      new Error('Model failed'),
    );
  });

  it('stops the worker on Cancel, and reports nothing of a crop it stopped', async () => {
    let options!: CutOutOptions;
    cropToObject.mockImplementation((_file, given) => {
      options = given;
      return new Promise((_resolve, reject) =>
        given.signal!.addEventListener('abort', () =>
          reject(new Error('Aborted')),
        ),
      );
    });
    const { result } = renderDraft();
    let starting!: Promise<void>;
    act(() => {
      starting = result.current.start(image, { tool: 'crop', source });
    });
    await vi.waitFor(() => expect(cropToObject).toHaveBeenCalled());

    await act(async () => {
      result.current.cancel();
      await starting;
    });

    expect(options.signal!.aborted).toBe(true);
    expect(result.current.edit).toEqual({ kind: 'closed' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('stops an earlier crop when another starts', async () => {
    const signals: AbortSignal[] = [];
    cropToObject.mockImplementation((_file, options) => {
      signals.push(options.signal!);
      return new Promise(() => {});
    });
    const { result } = renderDraft();
    act(() => {
      void result.current.start(image, { tool: 'crop', source });
    });
    await vi.waitFor(() => expect(signals).toHaveLength(1));

    act(() => {
      void result.current.start(
        { ...image, id: 'image-2' },
        { tool: 'crop', source },
      );
    });

    expect(signals[0].aborted).toBe(true);
  });

  it('stops a crop still working when the page goes', async () => {
    let signal!: AbortSignal;
    cropToObject.mockImplementation((_file, options) => {
      signal = options.signal!;
      return new Promise(() => {});
    });
    const { result, unmount } = renderDraft();
    act(() => {
      void result.current.start(image, { tool: 'crop', source });
    });
    await vi.waitFor(() => expect(cropToObject).toHaveBeenCalled());

    unmount();

    expect(signal.aborted).toBe(true);
  });

  it('hands the crop on as a step, then closes', async () => {
    const { result, onApply } = await started();

    act(() => result.current.apply());

    expect(onApply).toHaveBeenCalledExactlyOnceWith(uploadOf(crop));
    expect(kindOf(result.current.edit)).toBe('closed');
  });

  it('applies nothing before the crop is ready', async () => {
    cropToObject.mockResolvedValue({ kind: 'already-framed' });
    const { result, onApply } = await started();

    act(() => result.current.apply());

    expect(onApply).not.toHaveBeenCalled();
    expect(kindOf(result.current.edit)).toBe('unchanged');
  });
});

describe('useStoredEdit, removing the background', () => {
  const cutout: Cutout = {
    blob: new Blob(['cut-out'], { type: 'image/png' }),
    width: 300,
    height: 300,
    mode: 'mask',
    fillRatio: 0.5,
  };

  beforeEach(() => {
    removeBackground.mockReset().mockResolvedValue(cutout);
  });

  it('cuts the session’s photo out, through the same worker progress, and shows it see-through', async () => {
    const { result } = renderDraft();

    await act(() => result.current.start(image, { tool: 'cut-out', source }));

    expect(cropToObject).not.toHaveBeenCalled();
    expect(removeBackground.mock.calls[0][0]).toBe(source);
    expect(result.current.edit).toEqual({
      kind: 'ready',
      tool: 'cut-out',
      image,
      edited: { blob: cutout.blob, transparent: true },
    });
  });

  it('says so when no item is found', async () => {
    removeBackground.mockRejectedValue(new NoObjectFoundError());
    const { result } = renderDraft();

    await act(() => result.current.start(image, { tool: 'cut-out', source }));

    expect(result.current.edit).toEqual({
      kind: 'unchanged',
      tool: 'cut-out',
      image,
      reason: 'no-object',
    });
  });

  it('closes and names the background in what it says when the cut-out fails', async () => {
    removeBackground.mockRejectedValue(new Error('Model failed'));
    const { result } = renderDraft();

    await act(() => result.current.start(image, { tool: 'cut-out', source }));

    expect(result.current.edit).toEqual({ kind: 'closed' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The background could not be removed. The original is unchanged',
    );
  });

  it('hands the cut-out on as a see-through step', async () => {
    const { result, onApply } = renderDraft();
    await act(() => result.current.start(image, { tool: 'cut-out', source }));

    act(() => result.current.apply());

    expect(onApply).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ encoding: 'transparent' }),
    );
  });
});
