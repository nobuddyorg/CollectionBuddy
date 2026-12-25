'use client';

import { useId } from 'react';

import type { PairLayout } from '../../data/categories';
import { useI18n } from '../../i18n/useI18n';
import { labelClasses } from '../ui/labelClasses';
import { SegmentedButtons } from '../ui/SegmentedButtons';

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

  return (
    <div className="flex flex-col gap-1.5 border-t border-border pt-3">
      <span id={labelId} className={labelClasses()}>
        {t('category_select.pair_layout')}
      </span>
      <SegmentedButtons
        aria-labelledby={labelId}
        value={layout}
        options={['square', 'portrait', 'whole']}
        labels={{
          square: t('category_select.pair_layout_square'),
          portrait: t('category_select.pair_layout_portrait'),
          whole: t('category_select.pair_layout_whole'),
        }}
        onChange={onChange}
        testIdPrefix="pair-layout"
        size="md"
        disabled={saving}
        className="max-w-md"
      />
    </div>
  );
}
