'use client';

import { useI18n } from '../../i18n/useI18n';
import { downloadPercent } from '../BackgroundRemoval/downloadPercent';
import { buttonClasses } from '../ui/buttonClasses';
import { StatusSpinner } from '../ui/Spinner';
import type { BackfillOutcome } from './useBackfill';
import { useBackfill } from './useBackfill';

function Outcome({ outcome }: { outcome: BackfillOutcome }) {
  const { t, tCount } = useI18n();
  if (outcome.kind === 'finished') {
    return (
      <p data-testid="lookup-index-outcome" className="text-xs">
        {tCount('lookup.index_finished', { count: outcome.indexed })}
        {outcome.failed > 0 &&
          ` ${tCount('lookup.index_skipped', { count: outcome.failed })}`}
      </p>
    );
  }
  if (outcome.kind === 'cancelled') {
    return (
      <p data-testid="lookup-index-outcome" className="text-xs">
        {t('lookup.index_cancelled')}
      </p>
    );
  }
  if (outcome.kind === 'failed') {
    return (
      <div role="alert" className="space-y-1 text-xs">
        <p className="text-destructive">{t('lookup.index_failed')}</p>
        {/* Shown, not only logged: an installed app on a phone has no console to read it from. */}
        <p
          data-testid="lookup-index-error"
          className="break-words text-muted-foreground select-text"
        >
          {t('lookup.index_failed_reason', { reason: outcome.reason })}
        </p>
      </div>
    );
  }
  return null;
}

/** Photographs from before the setting, another device, an import or an editor: counted, and indexed on request. */
export function IndexPanel() {
  const { t, tCount } = useI18n();
  const { state, indexAll, cancel, recount } = useBackfill();

  if (state.kind === 'counting') {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <StatusSpinner size="sm" label={t('lookup.index_counting')} />
      </div>
    );
  }
  if (state.kind === 'countFailed') {
    return (
      <div className="space-y-1">
        <p role="alert" className="text-xs text-destructive">
          {t('lookup.index_count_failed')}
        </p>
        <button
          type="button"
          data-testid="lookup-index-recount"
          onClick={recount}
          className={buttonClasses()}
        >
          {t('common.retry')}
        </button>
      </div>
    );
  }
  if (state.kind === 'indexing') {
    const { progress, download } = state;
    return (
      <div className="space-y-2">
        <p
          role="status"
          data-testid="lookup-index-progress"
          className="text-xs"
        >
          {download !== 'none' && download.loaded < download.total
            ? t('lookup.preload_progress', {
                percent: downloadPercent(download),
              })
            : t('lookup.index_progress', {
                done: progress.indexed + progress.failed,
                total: progress.total,
              })}
        </p>
        <progress
          className="w-full"
          max={progress.total}
          value={progress.indexed + progress.failed}
          aria-label={t('lookup.index_label')}
        />
        <button
          type="button"
          data-testid="lookup-index-cancel"
          onClick={cancel}
          className={buttonClasses()}
        >
          {t('common.cancel')}
        </button>
      </div>
    );
  }
  const unindexed = state.unindexed;
  return (
    <div className="space-y-2" data-testid="lookup-index">
      <Outcome outcome={state.outcome} />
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
            onClick={() => void indexAll(unindexed)}
            className={buttonClasses()}
          >
            {t('lookup.index_start')}
          </button>
        </>
      )}
    </div>
  );
}
