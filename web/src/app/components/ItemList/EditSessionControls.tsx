'use client';

import { useI18n } from '../../i18n/useI18n';
import { buttonClasses, filledButtonClasses } from '../ui/buttonClasses';
import { Spinner, StatusSpinner } from '../ui/Spinner';
import { canUndo } from './editSession';
import {
  canSaveSession,
  type EditSessionApi,
  type SessionState,
} from './useEditSession';

/** The edit session's panel under the photo: Undo the last edit, Cancel them all, or Save them as one new photo. */
export function EditSessionControls({
  state,
  actions,
  busy,
}: {
  state: Exclude<SessionState, { kind: 'closed' }>;
  actions: Pick<EditSessionApi, 'undo' | 'save'> & { cancel: () => void };
  /** Another change to this entry's photos is still on its way. */
  busy: boolean;
}) {
  const { t } = useI18n();
  const saving = state.kind === 'open' && state.saving;

  return (
    <div
      role="group"
      data-testid="edit-session"
      aria-label={t('item_list.edit_photo')}
      className="absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 mx-auto max-w-md space-y-2 rounded-sm bg-card/95 p-3 shadow-lg ring-1 ring-control-border/60"
    >
      {state.kind === 'reading' && (
        <span className="flex min-h-11 items-center justify-center">
          <StatusSpinner size="sm" label={t('item_list.photo_reading')} />
        </span>
      )}
      {/* Three labels a phone cannot fit in one row wrap, the last taking the next row whole. */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-testid="session-undo"
          onClick={actions.undo}
          disabled={state.kind !== 'open' || saving || !canUndo(state.session)}
          className={buttonClasses('flex-auto disabled:opacity-60')}
        >
          {t('item_list.undo_edit')}
        </button>
        <button
          type="button"
          data-testid="session-cancel"
          onClick={actions.cancel}
          disabled={saving}
          className={buttonClasses('flex-auto disabled:opacity-60')}
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          data-testid="session-save"
          onClick={() => void actions.save()}
          disabled={busy || !canSaveSession(state)}
          aria-busy={saving}
          className={filledButtonClasses(
            'primary',
            'flex flex-auto items-center justify-center gap-2 disabled:opacity-60',
          )}
        >
          {saving && <Spinner size="sm" />}
          {t('common.save')}
        </button>
      </div>
    </div>
  );
}
