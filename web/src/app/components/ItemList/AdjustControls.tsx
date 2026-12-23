'use client';

import { useId } from 'react';

import { useI18n } from '../../i18n/useI18n';
import {
  ADJUSTMENT_RANGE,
  isUnadjusted,
  type AdjustmentProperty,
} from '../../lib/photoAdjustment';
import { buttonClasses, filledButtonClasses } from '../ui/buttonClasses';
import { Spinner } from '../ui/Spinner';
import {
  canApplyAdjustment,
  type AdjustDraft,
  type AdjustDraftApi,
} from './useAdjustDraft';

/** The adjustment's sliders under the photo they preview, then Reset, Cancel and Apply. */
export function AdjustControls({
  draft,
  actions,
  busy,
}: {
  draft: Extract<AdjustDraft, { kind: 'adjusting' }>;
  actions: Pick<AdjustDraftApi, 'set' | 'reset' | 'cancel' | 'apply'>;
  /** Another change to this entry's photos is still on its way. */
  busy: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  const { adjustment, applying } = draft;
  const locked = busy || applying;
  const sliders: { property: AdjustmentProperty; label: string }[] = [
    { property: 'brightness', label: t('item_list.adjust_brightness') },
    { property: 'contrast', label: t('item_list.adjust_contrast') },
    { property: 'saturation', label: t('item_list.adjust_saturation') },
  ];

  return (
    <div
      role="group"
      data-tool-panel
      tabIndex={-1}
      data-testid="adjust-controls"
      aria-label={t('item_list.adjust_label')}
      className="absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 mx-auto max-w-md space-y-1 rounded-sm bg-card/95 p-3 shadow-lg ring-1 ring-control-border/60 outline-none"
    >
      {sliders.map(({ property, label }) => {
        const value = t('item_list.adjust_value', {
          percent: adjustment[property],
        });
        return (
          <div key={property} className="flex items-center gap-2">
            <label
              htmlFor={`${id}-${property}`}
              className="w-24 shrink-0 text-sm"
            >
              {label}
            </label>
            <input
              id={`${id}-${property}`}
              type="range"
              data-testid={`adjust-${property}`}
              min={ADJUSTMENT_RANGE[property].min}
              max={ADJUSTMENT_RANGE[property].max}
              step={1}
              value={adjustment[property]}
              onChange={(event) =>
                actions.set(property, Number(event.target.value))
              }
              disabled={locked}
              aria-valuetext={value}
              className="min-h-11 min-w-0 flex-1 accent-primary"
            />
            <output
              htmlFor={`${id}-${property}`}
              data-testid={`adjust-${property}-value`}
              className="w-12 shrink-0 text-right font-label text-xs tabular-nums text-muted-foreground"
            >
              {value}
            </output>
          </div>
        );
      })}

      {/* Three labels a phone cannot fit in one row wrap, the last taking the next row whole. */}
      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          data-testid="adjust-reset"
          onClick={actions.reset}
          disabled={locked || isUnadjusted(adjustment)}
          className={buttonClasses('flex-auto disabled:opacity-60')}
        >
          {t('item_list.adjust_reset')}
        </button>
        <button
          type="button"
          data-testid="adjust-cancel"
          onClick={actions.cancel}
          disabled={applying}
          className={buttonClasses('flex-auto disabled:opacity-60')}
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          data-testid="adjust-apply"
          onClick={() => void actions.apply()}
          disabled={busy || !canApplyAdjustment(draft)}
          aria-busy={applying}
          className={filledButtonClasses(
            'primary',
            'flex flex-auto items-center justify-center gap-2 disabled:opacity-60',
          )}
        >
          {applying && <Spinner size="sm" />}
          {t('item_list.apply_edit')}
        </button>
      </div>
    </div>
  );
}
