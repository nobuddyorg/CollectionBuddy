'use client';

import { useCallback, useState } from 'react';
import dynamic from 'next/dynamic';

import { useI18n } from '../../i18n/useI18n';
import { Preview } from '../BackgroundRemoval/PhotoPreview';
import { EMPTY_ITEM_FORM_VALUES, ItemFormValues } from '../ItemForm/types';
import { loadItemForm } from '../ItemForm/load';
import { useCreateItem } from './useCreateItem';
import { Props } from './types';

// Loaded lazily: PlaceAutocomplete's geocoder is dead weight on pages that never open this form.
const ItemForm = dynamic(loadItemForm, { ssr: false });

export default function ItemCreate({
  categoryId,
  categoryName,
  onCreated,
  onCancel,
  onDirtyChange,
  photos,
  onPhotosChange,
}: Props) {
  const { t } = useI18n();
  const [formKey, setFormKey] = useState(0);
  const { create, isCreating } = useCreateItem(categoryId);

  const handleCreate = useCallback(
    async (values: ItemFormValues) => {
      const id = crypto.randomUUID();
      const ok = await create(values, id);
      if (!ok) return;
      onCreated(id);
      setFormKey((key) => key + 1);
    },
    [create, onCreated],
  );

  return (
    // No scroll anchoring here: useSteadyField does it, and twice would jump.
    <section className="relative space-y-3 [overflow-anchor:none]">
      {photos.map((photo) => (
        <figure key={photo.name} className="flex items-center gap-3">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-sm bg-muted">
            <Preview
              blob={photo}
              alt={t('item_create.attached_photo_alt')}
              testId="item-create-photo"
              className="h-full w-full object-cover"
            />
          </div>
          <figcaption className="text-xs text-muted-foreground">
            {t('item_create.attached_photo')}
          </figcaption>
        </figure>
      ))}
      <ItemForm
        key={formKey}
        categoryId={categoryId}
        initial={EMPTY_ITEM_FORM_VALUES}
        photoSource={{ kind: 'new', categoryName, photos, onPhotosChange }}
        submitting={isCreating}
        submitLabel={t('common.save')}
        onSubmit={(values) => void handleCreate(values)}
        onCancel={onCancel}
        onDirtyChange={onDirtyChange}
      />
    </section>
  );
}
