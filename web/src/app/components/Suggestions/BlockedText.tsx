'use client';

import type { SuggestionBlocker } from '../../data/suggestionOptIn';
import { useI18n } from '../../i18n/useI18n';

/** Why no photo, or not this one, is sent, whosever switch it is, and what still works. */
export function BlockedText({
  blocker,
  similar,
}: {
  blocker: SuggestionBlocker;
  /** Whether the lookup is on, which goes on comparing. */
  similar: boolean;
}) {
  const { t } = useI18n();
  const message = {
    off: {
      title: t('suggestions.switched_off'),
      reason: t('suggestions.switched_off_reason'),
    },
    owner_off: {
      title: t('suggestions.owner_off'),
      reason: t('suggestions.owner_off_reason'),
    },
    adder_off: {
      title: t('suggestions.adder_off'),
      reason: t('suggestions.adder_off_reason'),
    },
    no_photo: {
      title: t('suggestions.no_photo'),
      reason: t('suggestions.no_photo_reason'),
    },
    no_access: {
      title: t('suggestions.no_access'),
      reason: t('suggestions.no_access_reason'),
    },
  }[blocker];
  return (
    <div className="space-y-1 text-sm">
      <p className="font-semibold">{message.title}</p>
      <p>{message.reason}</p>
      {/* An entry cannot be saved there either, so nothing else is promised. */}
      {blocker !== 'no_access' && (
        <>
          {/* Nor can this device read a photo that is gone. */}
          {similar && blocker !== 'no_photo' && (
            <p>{t('suggestions.still_compares')}</p>
          )}
          <p>{t('suggestions.fill_in_yourself')}</p>
        </>
      )}
    </div>
  );
}
