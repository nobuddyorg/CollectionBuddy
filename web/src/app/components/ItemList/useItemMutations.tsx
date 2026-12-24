'use client';

import { useCallback, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import { deleteItem, updateItem } from '../../data/items';
import { geocodeOnce, photonLang } from '../../data/photon';
import { objectPathsOf, removeObjectsThenRows } from '../../data/imageRemoval';
import { isQuotaExceeded } from '../../data/quota';
import { useI18n } from '../../i18n/useI18n';
import { useToast } from '../Toast/ToastProvider';
import { useConfirm } from '../Confirm/ConfirmProvider';
import type { ItemFormValues } from '../ItemForm';
import { withLocatedPlace } from '../ItemForm/locatePlace';
import { hideDeleted, showAgain } from './pendingDeletes';
import type { ItemLite } from './types';

export function useItemMutations({
  setItems,
  reload,
  captureItemImagePaths,
  forgetItemImages,
}: {
  setItems: Dispatch<SetStateAction<ItemLite[]>>;
  reload: (options?: { silent?: boolean }) => Promise<void>;
  /** Read before `deleteItem`: the item row's cascade takes the images rows, and their paths, with it. */
  captureItemImagePaths: (
    itemId: string,
  ) => Promise<{ path_full: string; path_thumb: string | null }[]>;
  forgetItemImages: (itemId: string) => void;
}) {
  const { t, language } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [isSaving, setIsSaving] = useState(false);

  const saveEdit = useCallback(
    async (id: string, values: ItemFormValues): Promise<boolean> => {
      if (isSaving) return false;
      setIsSaving(true);
      try {
        // The DB is the normalization authority: merge the row it returns, not a client-side copy.
        const located = await withLocatedPlace(values, (place) =>
          geocodeOnce(place, { lang: photonLang(language) }),
        );
        const { data, error } = await updateItem(id, located);
        if (error || !data) {
          toast.reportError(
            'save item',
            error,
            isQuotaExceeded(error)
              ? t('item_list.text_quota_error')
              : t('item_list.save_error'),
          );
          return false;
        }
        setItems((previous) =>
          previous.map((item) =>
            item.id === id ? { ...item, ...data } : item,
          ),
        );
        toast.announce(t('item_list.changes_saved'));
        return true;
      } finally {
        setIsSaving(false);
      }
    },
    [isSaving, language, setItems, t, toast],
  );

  // The card is hidden on confirm; the delete runs once the toast's undo window closes, else it shows again.
  const removeItem = useCallback(
    async (id: string) => {
      if (!(await confirm(t('item_list.confirm_delete')))) return;

      hideDeleted(id);
      toast.success(t('item_list.entry_deleted'), {
        onUndo: () => showAgain(id),
        onExpire: async () => {
          try {
            const imagePaths = await captureItemImagePaths(id);
            const { error } = await removeObjectsThenRows({
              paths: imagePaths.flatMap(objectPathsOf),
              deleteRows: () => deleteItem(id),
            });
            if (error) throw error;
            forgetItemImages(id);
          } catch (error) {
            toast.reportError(
              'delete item',
              error,
              t('item_list.delete_error'),
            );
            showAgain(id);
            return;
          }
          // Awaited so sign-out, which waits on this commit, cannot clear the session under the refetch.
          await reload({ silent: true });
        },
      });
    },
    [confirm, t, toast, captureItemImagePaths, forgetItemImages, reload],
  );

  return { saveEdit, isSaving, removeItem };
}
