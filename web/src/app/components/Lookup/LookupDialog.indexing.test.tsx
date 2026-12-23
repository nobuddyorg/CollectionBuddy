// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import type { BackfillProgress } from './backfill';

type IndexOptions = {
  signal: AbortSignal;
  onProgress: (progress: BackfillProgress) => void;
};

const runtime = vi.hoisted(() => ({
  listUnindexed: vi.fn(),
  indexAll:
    vi.fn<
      (photographs: unknown, options: IndexOptions) => Promise<BackfillProgress>
    >(),
  lookUp: vi.fn(),
}));
vi.mock('./load', () => ({ loadLookupRuntime: async () => runtime }));

import LookupDialog from './LookupDialog';

const photo = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: () => 'blob:photo',
    revokeObjectURL: vi.fn(),
  });
  runtime.listUnindexed.mockResolvedValue(
    ['a', 'b', 'c'].map((id) => ({
      image_id: id,
      path_full: `u/${id}.webp`,
      path_thumb: null,
    })),
  );
  runtime.indexAll.mockImplementation((_photographs, { onProgress }) => {
    onProgress({ indexed: 1, failed: 0, total: 3 });
    return new Promise(() => {});
  });
  runtime.lookUp.mockResolvedValue({
    result: { kind: 'nothing' },
    photoUrls: {},
  });
  return () => vi.unstubAllGlobals();
});

describe('LookupDialog, while photos are being indexed', () => {
  it('goes on indexing when a photo is chosen, says what is left with the answer, and stops only on closing', async () => {
    const { unmount } = render(
      <I18nProvider>
        <LookupDialog
          canAdd
          onClose={vi.fn()}
          onOpenEntry={vi.fn()}
          onAddAsNew={vi.fn()}
        />
      </I18nProvider>,
    );
    await userEvent.click(await screen.findByTestId('lookup-index-start'));
    const { signal } = runtime.indexAll.mock.calls[0][1];

    await userEvent.upload(screen.getByTestId('lookup-choose-photo'), photo);

    expect(await screen.findByTestId('lookup-unindexed')).toHaveTextContent(
      '2 photos are not indexed yet',
    );
    expect(signal.aborted).toBe(false);

    await userEvent.click(screen.getByTestId('lookup-again'));
    expect(screen.getByTestId('lookup-index-progress')).toHaveTextContent(
      'Indexed 1 of 3',
    );

    unmount();
    expect(signal.aborted).toBe(true);
  });
});
