'use client';

import { useEffect } from 'react';
import { ModelDownloadControl } from '../BackgroundRemoval/ModelDownloadControl';
import { downloadPercent } from '../BackgroundRemoval/downloadPercent';
import { useI18n } from '../../i18n/useI18n';
import { SettingRow } from '../ui/SettingRow';
import {
  detectCachedLookupModel,
  preloadLookupModel,
  useLookupModelState,
} from './modelPreload';
import { useLookupPreference } from './useLookupPreference';

/** The opt-in, off by default: until someone ticks it, nothing is downloaded and no photo is fingerprinted. */
export function LookupSetting() {
  const { t } = useI18n();
  const { enabled, setEnabled } = useLookupPreference();
  const model = useLookupModelState();
  const percent = model.status === 'downloading' ? downloadPercent(model) : 0;
  // The menu mounts this on every open, so a download since the last one counts too; never before the opt-in.
  useEffect(() => {
    if (enabled) void detectCachedLookupModel();
  }, [enabled]);
  return (
    <SettingRow
      testIdPrefix="lookup"
      label={t('lookup.setting_label')}
      infoLabel={t('lookup.info_label')}
      hint={t('lookup.setting_hint')}
      checked={enabled}
      onChange={setEnabled}
      control={
        enabled && (
          <ModelDownloadControl
            state={model}
            labels={{
              download: t('lookup.preload'),
              progress: t('lookup.preload_progress', { percent }),
              percent: t('common.percent', { percent }),
              ready: t('lookup.preload_ready'),
            }}
            testIds={{
              download: 'lookup-model-preload',
              status: 'lookup-model-status',
            }}
            onDownload={() => void preloadLookupModel()}
          />
        )
      }
    >
      {enabled && model.status === 'failed' && (
        <p role="alert" className="text-xs text-destructive">
          {t('lookup.preload_failed')}
        </p>
      )}
    </SettingRow>
  );
}
