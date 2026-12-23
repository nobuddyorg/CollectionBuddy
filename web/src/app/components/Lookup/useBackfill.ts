'use client';

import { useEffect, useRef, useState } from 'react';
import type { UnindexedPhotograph } from '../../data/fingerprints';
import { errorText } from '../../lib/errorText';
import type { DownloadProgress } from '../../lib/fingerprint';
import type { BackfillProgress } from './backfill';
import { loadLookupRuntime } from './load';
import { markLookupModelReady } from './modelPreload';

/** How the last run ended, shown beside the count it left. */
export type BackfillOutcome =
  | { kind: 'none' }
  | { kind: 'finished'; indexed: number; failed: number }
  | { kind: 'cancelled' }
  | { kind: 'failed'; reason: string };

export type BackfillState =
  | { kind: 'counting' }
  | { kind: 'countFailed' }
  | {
      kind: 'counted';
      unindexed: UnindexedPhotograph[];
      outcome: BackfillOutcome;
    }
  | {
      kind: 'indexing';
      progress: BackfillProgress;
      download: DownloadProgress | 'none';
    };

/** How many photographs a lookup cannot find yet, as far as is known. */
export function unindexedLeft(state: BackfillState): number {
  if (state.kind === 'counted') return state.unindexed.length;
  if (state.kind === 'indexing') {
    return state.progress.total - state.progress.indexed;
  }
  return 0;
}

const NO_OUTCOME: BackfillOutcome = { kind: 'none' };

/** What is left to index, beside how the last run ended. */
function listed(outcome: BackfillOutcome): Promise<BackfillState> {
  return loadLookupRuntime()
    .then((runtime) => runtime.listUnindexed())
    .then(
      (unindexed): BackfillState => ({ kind: 'counted', unindexed, outcome }),
      (error: unknown): BackfillState => {
        console.error('Could not count the unindexed photographs', error);
        return { kind: 'countFailed' };
      },
    );
}

/** The photographs no fingerprint covers yet, and the run that indexes them; closing the dialog cancels it. */
export function useBackfill() {
  const [state, setState] = useState<BackfillState>({ kind: 'counting' });
  const running = useRef(new AbortController());
  // Aborted when the dialog closes; a remount opens a fresh one.
  const open = useRef(new AbortController());

  useEffect(() => {
    open.current = new AbortController();
    void listed(NO_OUTCOME).then(setState);
    return () => {
      open.current.abort();
      running.current.abort();
    };
  }, []);

  const count = async (outcome: BackfillOutcome) => {
    if (open.current.signal.aborted) return;
    setState({ kind: 'counting' });
    setState(await listed(outcome));
  };

  const indexAll = async (unindexed: UnindexedPhotograph[]) => {
    running.current = new AbortController();
    const { signal } = running.current;
    let progress: BackfillProgress = {
      indexed: 0,
      failed: 0,
      total: unindexed.length,
    };
    let download: DownloadProgress | 'none' = 'none';
    const show = () => {
      if (!signal.aborted) setState({ kind: 'indexing', progress, download });
    };
    show();
    let outcome: BackfillOutcome;
    try {
      const runtime = await loadLookupRuntime();
      const done = await runtime.indexAll(unindexed, {
        signal,
        onProgress: (next) => {
          progress = next;
          show();
        },
        onModelProgress: (next) => {
          download = next;
          show();
        },
      });
      markLookupModelReady();
      outcome = { kind: 'finished', ...done };
    } catch (error: unknown) {
      if (signal.aborted) {
        outcome = { kind: 'cancelled' };
      } else {
        console.error('Indexing the photographs failed', error);
        outcome = { kind: 'failed', reason: errorText(error) };
      }
    }
    // Re-listed, not subtracted: another device may have indexed some meanwhile.
    await count(outcome);
  };

  const cancel = () => running.current.abort();

  const recount = () => void count(NO_OUTCOME);

  return { state, indexAll, cancel, recount };
}

export type Backfill = ReturnType<typeof useBackfill>;
