'use client';

import { useId, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';
import { MenuQuotaNote } from './QuotaNote';
import { useSuggestionPreference } from './useSuggestionPreference';
import { useSuggestionQuota } from './useSuggestionQuota';

/** The opt-in, off by default: until someone ticks it, no photo is offered to be sent. */
export function SuggestionSetting() {
  const { t } = useI18n();
  const { enabled, setEnabled } = useSuggestionPreference();
  const { quota } = useSuggestionQuota(enabled);
  const hintId = useId();
  const [hintOpen, setHintOpen] = useState(false);
  return (
    <div className="px-3 py-0.5">
      <div className="flex items-center gap-2">
        <label className="flex flex-1 items-center gap-2 min-h-9 text-sm cursor-pointer">
          <input
            type="checkbox"
            data-testid="suggestions-toggle"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            aria-describedby={hintId}
            className="h-4 w-4 accent-primary"
          />
          {t('suggestions.setting_label')}
        </label>
        <button
          type="button"
          data-testid="suggestions-info"
          aria-label={t('suggestions.info_label')}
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
        data-testid="suggestions-hint"
        className="text-xs text-muted-foreground"
      >
        {t('suggestions.setting_hint')}
      </p>
      {enabled && <MenuQuotaNote quota={quota} />}
    </div>
  );
}
