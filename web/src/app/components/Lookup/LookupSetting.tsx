'use client';

import { useEffect, useId, useState } from 'react';
import Icon, { IconType } from '../Icon';
import { useI18n } from '../../i18n/useI18n';
import { downloadPercent } from '../BackgroundRemoval/downloadPercent';
import {
  detectCachedLookupModel,
  preloadLookupModel,
  useLookupModelState,
} from './modelPreload';
import { useLookupPreference } from './useLookupPreference';

function PreloadControl() {
  const { t } = useI18n();
  const state = useLookupModelState();
  // The menu mounts this on every open, so a lookup's download since the last one counts too.
  useEffect(() => {
    void detectCachedLookupModel();
  }, []);
  if (state.status === 'ready') {
    return (
      <p role="status" data-testid="lookup-model-status" className="text-xs">
        {t('lookup.preload_ready')}
      </p>
    );
  }
  if (state.status === 'downloading') {
    return (
      <p role="status" data-testid="lookup-model-status" className="text-xs">
        {t('lookup.preload_progress', { percent: downloadPercent(state) })}
      </p>
    );
  }
  return (
    <div className="space-y-1">
      {state.status === 'failed' && (
        <p role="alert" className="text-xs text-destructive">
          {t('lookup.preload_failed')}
        </p>
      )}
      <button
        type="button"
        data-testid="lookup-model-preload"
        onClick={() => void preloadLookupModel()}
        className="w-full text-left px-2 min-h-9 rounded-sm ring-1 ring-inset ring-control-border hover:bg-muted text-xs transition-colors"
      >
        {t('lookup.preload')}
      </button>
    </div>
  );
}

/** The opt-in, off by default: until someone ticks it, nothing is downloaded and no photo is fingerprinted. */
export function LookupSetting() {
  const { t } = useI18n();
  const { enabled, setEnabled } = useLookupPreference();
  const hintId = useId();
  const [hintOpen, setHintOpen] = useState(false);
  return (
    <div className="px-3 py-2 space-y-1.5">
      <div className="flex items-center gap-2">
        <label className="flex flex-1 items-center gap-2 min-h-9 text-sm cursor-pointer">
          <input
            type="checkbox"
            data-testid="lookup-toggle"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            aria-describedby={hintId}
            className="h-4 w-4 accent-primary"
          />
          {t('lookup.setting_label')}
        </label>
        <button
          type="button"
          data-testid="lookup-info"
          aria-label={t('lookup.info_label')}
          aria-expanded={hintOpen}
          aria-controls={hintId}
          onClick={() => setHintOpen((open) => !open)}
          className="flex h-9 w-9 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted transition-colors"
        >
          <Icon icon={IconType.Info} className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p
        id={hintId}
        hidden={!hintOpen}
        data-testid="lookup-hint"
        className="text-xs text-muted-foreground"
      >
        {t('lookup.setting_hint')}
      </p>
      {enabled && <PreloadControl />}
    </div>
  );
}
