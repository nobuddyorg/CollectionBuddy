'use client';

import { useRef } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { useKeptFocus } from '../Lookup/useKeptFocus';
import { useToast } from '../Toast/ToastProvider';
import { SettingRow } from '../ui/SettingRow';
import { MenuQuotaNote } from './QuotaNote';
import { useSuggestionPreference } from './useSuggestionPreference';
import { useSuggestionQuota } from './useSuggestionQuota';

/** The account's opt-in on every device, off by default: until someone ticks it, no photo is offered to be sent. */
export function SuggestionSetting() {
  const { t } = useI18n();
  const toast = useToast();
  const { state, enabled, setEnabled, retry } = useSuggestionPreference();
  const { quota } = useSuggestionQuota(enabled);
  const setting = useRef<HTMLDivElement>(null);
  // The retry disappears once it worked, and the focus it had with it.
  useKeptFocus(state, setting);

  const change = async (on: boolean) => {
    if (!(await setEnabled(on))) toast.error(t('suggestions.setting_unsaved'));
  };

  return (
    <div ref={setting} tabIndex={-1} className="outline-none">
      <SettingRow
        testIdPrefix="suggestions"
        label={t('suggestions.setting_label')}
        infoLabel={t('suggestions.info_label')}
        hint={
          <>
            <p>{t('suggestions.setting_hint')}</p>
            <p>{t('suggestions.setting_hint_shared')}</p>
          </>
        }
        checked={enabled}
        // Until it is known there is nothing to change: a press meant for "off" could turn it off.
        disabled={state === 'unknown' || state === 'unreadable'}
        onChange={(on) => void change(on)}
      >
        <MenuQuotaNote
          state={state}
          quota={quota}
          onRetry={() => void retry()}
        />
      </SettingRow>
    </div>
  );
}
