'use client';

import { useId } from 'react';

import type { CategorySummary } from '../../data/categories';
import { useI18n } from '../../i18n/useI18n';
import { labelClasses } from '../ui/labelClasses';
import { SegmentedButtons } from '../ui/SegmentedButtons';
import { PAIR_LAYOUTS, usePairLayouts } from './usePairLayouts';

/** How this device shows two photos side by side on the collection's cards; anyone who can open it may choose. */
export function PairLayoutChoice({
  category,
}: {
  category: Pick<CategorySummary, 'id' | 'pair_layout'>;
}) {
  const { t } = useI18n();
  const { pairLayoutOf, choosePairLayout } = usePairLayouts();
  const labelId = useId();
  const hintId = useId();

  return (
    <div className="flex flex-col gap-1.5 border-t border-border pt-3">
      <span id={labelId} className={labelClasses()}>
        {t('category_select.pair_layout')}
      </span>
      <SegmentedButtons
        aria-labelledby={labelId}
        aria-describedby={hintId}
        value={pairLayoutOf(category)}
        options={PAIR_LAYOUTS}
        labels={{
          square: t('category_select.pair_layout_square'),
          portrait: t('category_select.pair_layout_portrait'),
          whole: t('category_select.pair_layout_whole'),
        }}
        onChange={(layout) => choosePairLayout(category.id, layout)}
        testIdPrefix="pair-layout"
        size="md"
        className="max-w-md"
      />
      <p id={hintId} className="text-xs text-muted-foreground">
        {t('category_select.pair_layout_hint')}
      </p>
    </div>
  );
}
