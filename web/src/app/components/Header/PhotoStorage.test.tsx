// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readPhotoUsage, type PhotoUsage } from '../../data/photoUsage';
import { ToastWrapper } from '../providers.test-support';
import { PhotoStorage } from './PhotoStorage';

vi.mock('../../data/photoUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/photoUsage')>()),
  readPhotoUsage: vi.fn(),
}));

const MIB = 1024 * 1024;

function renderWith(usage: PhotoUsage) {
  vi.mocked(readPhotoUsage).mockResolvedValue({ data: usage, error: null });
  render(<PhotoStorage />, { wrapper: ToastWrapper });
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(readPhotoUsage).mockReset();
});

describe('PhotoStorage', () => {
  it('says how many photos there are and how much of the storage they take', async () => {
    renderWith({ photoCount: 1340, usedBytes: 128 * MIB });

    expect(
      await screen.findByText('1,340 photos · 128 of 512 MiB'),
    ).toBeVisible();
    expect(
      screen.getByRole<HTMLProgressElement>('progressbar', {
        name: 'Photo storage',
      }).position,
    ).toBe(0.25);
  });

  it('speaks of one photo in the singular', async () => {
    renderWith({ photoCount: 1, usedBytes: 0.3 * MIB });

    expect(await screen.findByText('1 photo · 0.3 of 512 MiB')).toBeVisible();
  });

  it('keeps an empty account’s bar at zero rather than indeterminate', async () => {
    renderWith({ photoCount: 0, usedBytes: 0 });

    expect(await screen.findByText('0 photos · 0 of 512 MiB')).toBeVisible();
    expect(screen.getByRole<HTMLProgressElement>('progressbar').position).toBe(
      0,
    );
  });

  it('shows an indeterminate bar until the figure arrives', () => {
    vi.mocked(readPhotoUsage).mockReturnValue(new Promise(() => {}));
    render(<PhotoStorage />, { wrapper: ToastWrapper });

    expect(screen.getByText('Loading…')).toBeVisible();
    expect(screen.getByRole<HTMLProgressElement>('progressbar').position).toBe(
      -1,
    );
  });

  it('says so when the figure cannot be read', async () => {
    const error = new Error('offline');
    vi.mocked(readPhotoUsage).mockResolvedValue({ data: null, error });
    render(<PhotoStorage />, { wrapper: ToastWrapper });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The storage used could not be loaded.',
    );
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(console.error).toHaveBeenCalledWith(
      'reading the photo storage used failed',
      error,
    );
  });
});
