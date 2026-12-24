'use client';

import { useCallback, useState } from 'react';
import dynamic from 'next/dynamic';

import CenteredModal from '../CenteredModal';
import { EMPTY_ITEM_FORM_VALUES, ItemFormValues } from '../ItemForm/types';
import { loadItemForm } from '../ItemForm/load';
import { useI18n } from '../../i18n/useI18n';
import { useGuardedModalClose } from '../../lib/useGuardedModalClose';
import type { ItemLite } from './types';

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
  item,
  isSaving,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  categoryId: string;
  item: ItemLite | null;
  isSaving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ItemFormValues) => void;
}) {
  const { t } = useI18n();
  const [isDirty, setIsDirty] = useState(false);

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
    >
      <section className="relative">
        <ItemForm
          key={item?.id}
          categoryId={categoryId}
          initial={valuesFor(item)}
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
