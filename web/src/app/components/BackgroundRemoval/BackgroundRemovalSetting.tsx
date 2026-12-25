'use client';

import { useEffect } from 'react';
import { ModelDownloadControl } from './ModelDownloadControl';
import { downloadPercent } from './downloadPercent';
import { useI18n } from '../../i18n/useI18n';
import { SettingRow } from '../ui/SettingRow';
import {
  detectCachedModel,
  preloadModel,
  usePreloadState,
} from './modelPreload';
import { useBackgroundRemovalPreference } from './useBackgroundRemovalPreference';

/** The opt-in, off by default: until someone ticks it, uploads work exactly as before and nothing is downloaded. */
export function BackgroundRemovalSetting() {
  const { t } = useI18n();
  const { enabled, setEnabled } = useBackgroundRemovalPreference();
  const model = usePreloadState();
  const percent = model.status === 'downloading' ? downloadPercent(model) : 0;
  // The menu mounts this on every open, so a download since the last one counts too; never before the opt-in.
  useEffect(() => {
    if (enabled) void detectCachedModel();
  }, [enabled]);
  return (
    <SettingRow
      testIdPrefix="background-removal"
      label={t('background_removal.setting_label')}
      infoLabel={t('background_removal.info_label')}
      hint={t('background_removal.setting_hint')}
      checked={enabled}
      onChange={setEnabled}
      control={
        enabled && (
          <ModelDownloadControl
            state={model}
            labels={{
              download: t('background_removal.preload'),
              progress: t('background_removal.preload_progress', { percent }),
              percent: t('common.percent', { percent }),
              ready: t('background_removal.preload_ready'),
            }}
            testIds={{ download: 'model-preload', status: 'model-status' }}
            onDownload={() => void preloadModel()}
          />
        )
      }
    >
      {enabled && model.status === 'failed' && (
        <p role="alert" className="text-xs text-destructive">
          {t('background_removal.preload_failed')}
        </p>
      )}
    </SettingRow>
  );
}
