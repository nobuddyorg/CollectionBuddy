// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import type { UnindexedPhotograph } from '../../data/fingerprints';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { BackfillState } from './useBackfill';

const backfill = vi.hoisted(
  (): {
    state: BackfillState;
    indexAll: Mock;
    cancel: Mock;
    recount: Mock;
  } => ({
    state: { kind: 'counting' },
    indexAll: vi.fn(),
    cancel: vi.fn(),
    recount: vi.fn(),
  }),
);
vi.mock('./useBackfill', () => ({ useBackfill: () => backfill }));

import { IndexPanel } from './IndexPanel';

const photograph = (id: string): UnindexedPhotograph => ({
  image_id: id,
  path_full: `u/${id}.webp`,
  path_thumb: null,
});

function renderPanel(state: BackfillState) {
  backfill.state = state;
  render(
    <I18nProvider>
      <IndexPanel />
    </I18nProvider>,
  );
}

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.clearAllMocks();
});

describe('IndexPanel', () => {
  it('says it is counting', () => {
    renderPanel({ kind: 'counting' });

    expect(
      screen.getByRole('status', {
        name: 'Counting the photos not yet indexed…',
      }),
    ).toBeVisible();
  });

  it('reports a failed count and counts again on request', async () => {
    renderPanel({ kind: 'countFailed' });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not count the photos not yet indexed.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(backfill.recount).toHaveBeenCalledOnce();
  });

  it('says every photo is indexed and offers nothing to start', () => {
    renderPanel({ kind: 'counted', unindexed: [], outcome: { kind: 'none' } });

    expect(screen.getByTestId('lookup-index-count')).toHaveTextContent(
      'Every photo you can index is indexed.',
    );
    expect(screen.queryByTestId('lookup-index-start')).toBeNull();
    expect(screen.queryByTestId('lookup-index-outcome')).toBeNull();
  });

  it('counts the unindexed photos and indexes exactly those on request', async () => {
    const unindexed = [photograph('a'), photograph('b')];
    renderPanel({ kind: 'counted', unindexed, outcome: { kind: 'none' } });

    expect(screen.getByTestId('lookup-index-count')).toHaveTextContent(
      '2 photos are not indexed yet, so a lookup cannot find them.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Index now' }));
    expect(backfill.indexAll).toHaveBeenCalledExactlyOnceWith(unindexed);
  });

  it('counts a single unindexed photo in the singular', () => {
    renderPanel({
      kind: 'counted',
      unindexed: [photograph('a')],
      outcome: { kind: 'none' },
    });

    expect(screen.getByTestId('lookup-index-count')).toHaveTextContent(
      '1 photo is not indexed yet, so a lookup cannot find it.',
    );
  });

  it('shows the progress of a run, and cancels it', async () => {
    renderPanel({
      kind: 'indexing',
      progress: { indexed: 3, failed: 1, total: 10 },
      download: 'none',
    });

    expect(screen.getByTestId('lookup-index-progress')).toHaveTextContent(
      'Indexed 4 of 10',
    );
    const bar = screen.getByRole('progressbar', { name: 'Indexing photos' });
    expect(bar).toHaveAttribute('max', '10');
    expect(bar).toHaveAttribute('value', '4');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(backfill.cancel).toHaveBeenCalledOnce();
  });

  it('shows the model download while it is still under way, then the photos', () => {
    renderPanel({
      kind: 'indexing',
      progress: { indexed: 0, failed: 0, total: 10 },
      download: { loaded: 12, total: 24 },
    });
    expect(screen.getByTestId('lookup-index-progress')).toHaveTextContent(
      'Downloading model: 50%',
    );
  });

  it('counts photos again once the download has finished', () => {
    renderPanel({
      kind: 'indexing',
      progress: { indexed: 2, failed: 0, total: 10 },
      download: { loaded: 24, total: 24 },
    });
    expect(screen.getByTestId('lookup-index-progress')).toHaveTextContent(
      'Indexed 2 of 10',
    );
  });

  it('reports a finished run, with any photo it skipped', () => {
    renderPanel({
      kind: 'counted',
      unindexed: [photograph('a'), photograph('b')],
      outcome: { kind: 'finished', indexed: 5, failed: 2 },
    });

    expect(screen.getByTestId('lookup-index-outcome')).toHaveTextContent(
      '5 photos indexed. 2 could not be read and were skipped.',
    );
  });

  it('reports a finished run with nothing skipped, in the singular', () => {
    renderPanel({
      kind: 'counted',
      unindexed: [],
      outcome: { kind: 'finished', indexed: 1, failed: 0 },
    });

    expect(screen.getByTestId('lookup-index-outcome')).toHaveTextContent(
      /^1 photo indexed\.$/,
    );
  });

  it('reports one skipped photo in the singular', () => {
    renderPanel({
      kind: 'counted',
      unindexed: [photograph('a')],
      outcome: { kind: 'finished', indexed: 0, failed: 1 },
    });

    expect(screen.getByTestId('lookup-index-outcome')).toHaveTextContent(
      '1 could not be read and was skipped.',
    );
  });

  it('reports a cancelled run, which the rest can resume', () => {
    renderPanel({
      kind: 'counted',
      unindexed: [photograph('a')],
      outcome: { kind: 'cancelled' },
    });

    expect(screen.getByTestId('lookup-index-outcome')).toHaveTextContent(
      'Indexing stopped. The rest can be indexed later.',
    );
    expect(screen.getByRole('button', { name: 'Index now' })).toBeEnabled();
  });

  it('reports a failed run as an alert that says why', () => {
    renderPanel({
      kind: 'counted',
      unindexed: [photograph('a')],
      outcome: { kind: 'failed', reason: 'TypeError: Load failed' },
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Indexing stopped with an error. Please try again.Details: TypeError: Load failed',
    );
  });
});
