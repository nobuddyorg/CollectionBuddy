'use client';

import { useId, useRef, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';
import { useKeptFocus } from '../Lookup/useKeptFocus';
import { useToast } from '../Toast/ToastProvider';
import { MenuQuotaNote } from './QuotaNote';
import { useSuggestionPreference } from './useSuggestionPreference';
import { useSuggestionQuota } from './useSuggestionQuota';

/** The account's opt-in on every device, off by default: until someone ticks it, no photo is offered to be sent. */
export function SuggestionSetting() {
  const { t } = useI18n();
  const toast = useToast();
  const { state, enabled, setEnabled, retry } = useSuggestionPreference();
  const { quota } = useSuggestionQuota(enabled);
  const hintId = useId();
  const [hintOpen, setHintOpen] = useState(false);
  const setting = useRef<HTMLDivElement>(null);
  // The retry disappears once it worked, and the focus it had with it.
  useKeptFocus(state, setting);

  const change = async (on: boolean) => {
    if (!(await setEnabled(on))) toast.error(t('suggestions.setting_unsaved'));
  };

  return (
    <div ref={setting} tabIndex={-1} className="px-3 py-0.5 outline-none">
      <div className="flex items-center gap-2">
        <label className="flex flex-1 items-center gap-2 min-h-9 text-sm cursor-pointer">
          <input
            type="checkbox"
            data-testid="suggestions-toggle"
            checked={enabled}
            // Until it is known there is nothing to change: a press meant for "off" could turn it off.
            disabled={state === 'unknown' || state === 'unreadable'}
            onChange={(event) => void change(event.target.checked)}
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
      <div
        id={hintId}
        hidden={!hintOpen}
        data-testid="suggestions-hint"
        className="space-y-1 pb-1 text-xs text-muted-foreground"
      >
        <p>{t('suggestions.setting_hint')}</p>
        <p>{t('suggestions.setting_hint_shared')}</p>
      </div>
      <MenuQuotaNote state={state} quota={quota} onRetry={() => void retry()} />
    </div>
  );
}
