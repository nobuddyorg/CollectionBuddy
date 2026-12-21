'use client';

import { useId } from 'react';

import type { PairLayout } from '../../data/categories';
import { useI18n } from '../../i18n/useI18n';
import { labelClasses } from '../ui/labelClasses';

/** How the collection's cards show two photos side by side; its owner's choice, seen by everyone it is shared with. */
export function PairLayoutChoice({
  layout,
  saving,
  onChange,
}: {
  layout: PairLayout;
  saving: boolean;
  onChange: (layout: PairLayout) => void;
}) {
  const { t } = useI18n();
  const labelId = useId();
  const options: { value: PairLayout; label: string }[] = [
    { value: 'square', label: t('category_select.pair_layout_square') },
    { value: 'portrait', label: t('category_select.pair_layout_portrait') },
    { value: 'whole', label: t('category_select.pair_layout_whole') },
  ];

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex flex-col gap-1.5 border-t border-border pt-3"
    >
      <span id={labelId} className={labelClasses()}>
        {t('category_select.pair_layout')}
      </span>
      <div className="flex flex-wrap gap-2">
        {options.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            data-testid={`pair-layout-${value}`}
            aria-pressed={value === layout}
            disabled={saving}
            onClick={() => onChange(value)}
            className={`min-h-11 px-3 rounded-sm font-label text-xs transition-colors ${
              value === layout
                ? 'bg-primary text-primary-foreground'
                : 'ring-1 ring-inset ring-control-border hover:bg-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
