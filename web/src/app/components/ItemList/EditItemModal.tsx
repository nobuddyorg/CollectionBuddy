'use client';

import { useCallback, useState } from 'react';
import dynamic from 'next/dynamic';

import CenteredModal from '../CenteredModal';
import { EMPTY_ITEM_FORM_VALUES, ItemFormValues } from '../ItemForm/types';
import { loadItemForm } from '../ItemForm/load';
import { useI18n } from '../../i18n/useI18n';
import { useBeforeUnloadGuard } from '../../lib/useBeforeUnloadGuard';
import { useGuardedModalClose } from '../../lib/useGuardedModalClose';
import type { ImageEntry, ItemLite } from './types';

const ItemForm = dynamic(loadItemForm, { ssr: false });

// A snapshot taken when edit was pressed, so the form can't shift under the user if the list changes.
function valuesFor(item: ItemLite | null): ItemFormValues {
  if (!item) return EMPTY_ITEM_FORM_VALUES;
  return {
    title: item.title,
    description: item.description ?? '',
    place: item.place ?? '',
    // Round-tripped, so only an edit of the place field itself replaces the existing pin.
    place_lat: item.place_lat,
    place_lng: item.place_lng,
    tags: item.tags,
  };
}

export function EditItemModal({
  open,
  categoryId,
  categoryName,
  item,
  images,
  isSaving,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  categoryId: string;
  categoryName: string;
  item: ItemLite | null;
  /** The entry's photos by now, for suggestions; one being deleted is not among them. */
  images: ImageEntry[];
  isSaving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ItemFormValues) => void;
}) {
  const { t } = useI18n();
  const [isDirty, setIsDirty] = useState(false);

  // Fills a phone's screen like a page, where Back would drop everything unasked.
  useBeforeUnloadGuard(open && isDirty);

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);
  const discard = useCallback(() => setIsDirty(false), []);
  const guardedClose = useGuardedModalClose({
    isDirty,
    onClose: close,
    onDiscard: discard,
  });

  return (
    <CenteredModal
      open={open}
      onOpenChange={guardedClose}
      title={t('item_list.edit_item')}
      size="full-on-phone"
    >
      {/* No scroll anchoring here: useSteadyField does it, and twice would jump. */}
      <section className="relative [overflow-anchor:none]">
        <ItemForm
          key={item?.id}
          categoryId={categoryId}
          initial={valuesFor(item)}
          photoSource={{
            kind: 'stored',
            categoryName,
            entryId: item?.id ?? '',
            photos: images,
          }}
          submitLabel={t('common.save')}
          submitting={isSaving}
          onSubmit={onSubmit}
          onCancel={guardedClose}
          onDirtyChange={setIsDirty}
        />
      </section>
    </CenteredModal>
  );
}
