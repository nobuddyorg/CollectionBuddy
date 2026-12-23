// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { UnindexedPhotograph } from '../../data/fingerprints';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { BackfillState } from './useBackfill';

import { IndexPanel } from './IndexPanel';

const backfill = { indexAll: vi.fn(), cancel: vi.fn(), recount: vi.fn() };

const photograph = (id: string): UnindexedPhotograph => ({
  image_id: id,
  path_full: `u/${id}.webp`,
  path_thumb: null,
});

function renderPanel(state: BackfillState) {
  const panel = (shown: BackfillState) => (
    <I18nProvider>
      <IndexPanel backfill={{ ...backfill, state: shown }} />
    </I18nProvider>
  );
  const { rerender } = render(panel(state));
  return { moveTo: (next: BackfillState) => rerender(panel(next)) };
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
    expect(screen.getByTestId('lookup-index-outcome')).toBeEmptyDOMElement();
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

    const count = screen.getByTestId('lookup-index-progress');
    expect(count).toHaveTextContent('Indexed 4 of 10');
    // The labelled bar carries it: in a live region every photo would queue an announcement.
    expect(count.closest('[role="status"]')).toBeNull();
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

  it('announces how a run ended through one live region, there and empty until then', () => {
    const { moveTo } = renderPanel({
      kind: 'indexing',
      progress: { indexed: 0, failed: 0, total: 1 },
      download: 'none',
    });
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();

    moveTo({ kind: 'counting' });
    moveTo({
      kind: 'counted',
      unindexed: [],
      outcome: { kind: 'finished', indexed: 1, failed: 0 },
    });

    expect(region).toBeInTheDocument();
    expect(region).toHaveTextContent('1 photo indexed.');
  });

  it('keeps focus on the panel when starting or stopping a run takes its button away', () => {
    const counted: BackfillState = {
      kind: 'counted',
      unindexed: [photograph('a')],
      outcome: { kind: 'none' },
    };
    const { moveTo } = renderPanel(counted);
    act(() => screen.getByTestId('lookup-index-start').focus());

    moveTo({
      kind: 'indexing',
      progress: { indexed: 0, failed: 0, total: 1 },
      download: 'none',
    });
    expect(screen.getByTestId('lookup-index')).toHaveFocus();

    act(() => screen.getByTestId('lookup-index-cancel').focus());
    moveTo({ kind: 'counting' });
    expect(screen.getByTestId('lookup-index')).toHaveFocus();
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
