'use client';

import { useRef } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { downloadPercent } from '../BackgroundRemoval/downloadPercent';
import { buttonClasses } from '../ui/buttonClasses';
import { PROGRESS_BAR } from '../ui/progressClasses';
import { StatusSpinner } from '../ui/Spinner';
import type { Backfill, BackfillState } from './useBackfill';
import { useKeptFocus } from './useKeptFocus';

type Translations = Pick<ReturnType<typeof useI18n>, 't' | 'tCount'>;

/** What a run that ended well or was stopped says; empty otherwise, so the live region stays mounted. */
function outcomeText(state: BackfillState, { t, tCount }: Translations) {
  if (state.kind !== 'counted') return '';
  const { outcome } = state;
  if (outcome.kind === 'cancelled') return t('lookup.index_cancelled');
  if (outcome.kind !== 'finished') return '';
  const finished = tCount('lookup.index_finished', { count: outcome.indexed });
  if (outcome.failed === 0) return finished;
  return `${finished} ${tCount('lookup.index_skipped', { count: outcome.failed })}`;
}

function Failure({ reason }: { reason: string }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="space-y-1 text-xs">
      <p className="text-destructive">{t('lookup.index_failed')}</p>
      {/* Shown, not only logged: an installed app on a phone has no console to read it from. */}
      <p
        data-testid="lookup-index-error"
        className="break-words text-muted-foreground select-text"
      >
        {t('lookup.index_failed_reason', { reason })}
      </p>
    </div>
  );
}

function CountFailed({ onRecount }: { onRecount: () => void }) {
  const { t } = useI18n();
  return (
    <>
      <p role="alert" className="text-xs text-destructive">
        {t('lookup.index_count_failed')}
      </p>
      <button
        type="button"
        data-testid="lookup-index-recount"
        onClick={onRecount}
        className={buttonClasses()}
      >
        {t('common.retry')}
      </button>
    </>
  );
}

function Indexing({
  state: { progress, download },
  onCancel,
}: {
  state: Extract<BackfillState, { kind: 'indexing' }>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <p data-testid="lookup-index-progress" className="text-xs">
        {download !== 'none' && download.loaded < download.total
          ? t('lookup.preload_progress', { percent: downloadPercent(download) })
          : t('lookup.index_progress', {
              done: progress.indexed + progress.failed,
              total: progress.total,
            })}
      </p>
      <progress
        className={PROGRESS_BAR}
        max={progress.total}
        value={progress.indexed + progress.failed}
        aria-label={t('lookup.index_label')}
      />
      <button
        type="button"
        data-testid="lookup-index-cancel"
        onClick={onCancel}
        className={buttonClasses()}
      >
        {t('common.cancel')}
      </button>
    </>
  );
}

function Counted({
  state: { unindexed, outcome },
  onStart,
}: {
  state: Extract<BackfillState, { kind: 'counted' }>;
  onStart: () => void;
}) {
  const { t, tCount } = useI18n();
  return (
    <>
      {outcome.kind === 'failed' && <Failure reason={outcome.reason} />}
      {unindexed.length === 0 ? (
        <p
          data-testid="lookup-index-count"
          className="text-xs text-muted-foreground"
        >
          {t('lookup.index_complete')}
        </p>
      ) : (
        <>
          <p data-testid="lookup-index-count" className="text-xs">
            {tCount('lookup.index_missing', { count: unindexed.length })}
          </p>
          <button
            type="button"
            data-testid="lookup-index-start"
            onClick={onStart}
            className={buttonClasses()}
          >
            {t('lookup.index_start')}
          </button>
        </>
      )}
    </>
  );
}

/** Photographs from before the setting, another device, an import or an editor: counted, and indexed on request. */
export function IndexPanel({ backfill }: { backfill: Backfill }) {
  const translations = useI18n();
  const { state, indexAll, cancel, recount } = backfill;
  const panel = useRef<HTMLDivElement>(null);
  useKeptFocus(state.kind, panel);
  const outcome = outcomeText(state, translations);

  return (
    <div
      ref={panel}
      tabIndex={-1}
      data-testid="lookup-index"
      className="space-y-2 outline-none"
    >
      <p
        role="status"
        data-testid="lookup-index-outcome"
        className={outcome ? 'text-xs' : 'sr-only'}
      >
        {outcome}
      </p>
      {state.kind === 'counting' && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <StatusSpinner
            size="sm"
            label={translations.t('lookup.index_counting')}
          />
        </div>
      )}
      {state.kind === 'countFailed' && <CountFailed onRecount={recount} />}
      {state.kind === 'indexing' && (
        <Indexing state={state} onCancel={cancel} />
      )}
      {state.kind === 'counted' && (
        <Counted state={state} onStart={() => void indexAll(state.unindexed)} />
      )}
    </div>
  );
}
