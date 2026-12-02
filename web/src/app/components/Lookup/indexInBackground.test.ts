// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { indexInBackground } from './indexInBackground';
import { loadLookupRuntime } from './load';
import { LOOKUP_STORAGE_KEY } from './useLookupPreference';

vi.mock('./load', () => ({ loadLookupRuntime: vi.fn() }));

const photo = new Blob(['jpeg'], { type: 'image/jpeg' });

function loadRuntime(indexNewPhotograph: () => Promise<void>) {
  vi.mocked(loadLookupRuntime).mockResolvedValue({
    indexNewPhotograph,
  } as never);
}

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('indexInBackground', () => {
  it('loads nothing on a device that has not opted in', () => {
    indexInBackground('image-1', photo);

    expect(loadLookupRuntime).not.toHaveBeenCalled();
  });

  it('fingerprints the stored photograph on a device that opted in', async () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    const indexNewPhotograph = vi.fn().mockResolvedValue(undefined);
    loadRuntime(indexNewPhotograph);

    indexInBackground('image-1', photo);

    await vi.waitFor(() =>
      expect(indexNewPhotograph).toHaveBeenCalledWith('image-1', photo),
    );
    expect(warn).not.toHaveBeenCalled();
  });

  // The upload already succeeded; a missing fingerprint only leaves the photograph for the backfill.
  it('logs a failed fingerprint instead of failing the upload', async () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    const failure = new Error('insert failed');
    loadRuntime(vi.fn().mockRejectedValue(failure));

    expect(() => indexInBackground('image-1', photo)).not.toThrow();

    await vi.waitFor(() =>
      expect(warn).toHaveBeenCalledWith(
        'The new photograph was not indexed',
        failure,
      ),
    );
  });

  it('logs a lookup chunk that will not load', async () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    const failure = new Error('chunk failed');
    vi.mocked(loadLookupRuntime).mockRejectedValue(failure);

    indexInBackground('image-1', photo);

    await vi.waitFor(() =>
      expect(warn).toHaveBeenCalledWith(
        'The new photograph was not indexed',
        failure,
      ),
    );
  });
});
