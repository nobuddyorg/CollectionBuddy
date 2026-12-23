'use client';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  createImageRow,
  deleteImageRow,
  listImagesForItems,
  readImageCreatedAt,
  type ImageListRow,
} from '../../data/images';
import { moveItemCover } from '../../data/cover';
import { removeObjectsThenRows } from '../../data/imageRemoval';
import { isPhotoStorageFull, isQuotaExceeded } from '../../data/quota';
import type { ImageEntry } from './types';
import { useConfirm } from '../Confirm/ConfirmProvider';
import { useToast } from '../Toast/ToastProvider';
import { useI18n } from '../../i18n/useI18n';
import type { Translate } from '../../i18n/I18nProvider';
import {
  entryDataOf,
  entryPaths,
  groupImageRows,
  keepingShown,
  mergeSigned,
  RENDERABLE_PLATES,
  signAllEntries,
  signEntries,
} from './imageEntries';
import type { PhotoUpload } from '../../data/photoType';
import { idAfter } from '../../lib/idAfter';
import { useSyncedRef } from '../../lib/useSyncedRef';
import { storePhotoPair } from './storePhoto';
import { indexInBackground } from '../Lookup/indexInBackground';
import {
  hideDeleted,
  readHiddenIds,
  showAgain,
  useHiddenIds,
  withoutHidden,
} from './pendingDeletes';
import { useSignedUrlRefresh } from './useSignedUrlRefresh';

function withoutItems(loading: Set<string>, itemIds: string[]): Set<string> {
  const next = new Set(loading);
  for (const itemId of itemIds) next.delete(itemId);
  return next;
}

// An item forgotten because its entry's delete committed stays forgotten.
function updatingItem(
  itemId: string,
  update: (entries: ImageEntry[]) => ImageEntry[],
) {
  return (previous: Record<string, ImageEntry[]>) =>
    Object.hasOwn(previous, itemId)
      ? { ...previous, [itemId]: update(previous[itemId]) }
      : previous;
}

/** The app's storage before the owner's quota: deleting her own photographs may not free enough of it. */
function uploadErrorMessage(error: unknown, t: Translate): string {
  if (isPhotoStorageFull(error)) return t('item_list.photo_storage_full_error');
  if (isQuotaExceeded(error)) return t('item_list.photo_quota_error');
  return t('item_list.upload_error');
}

export function useItemImages() {
  const { t } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [pendingUploads, setPendingUploads] = useState<Record<string, number>>(
    {},
  );
  const [images, setImages] = useState<Record<string, ImageEntry[]>>({});
  // Distinct from "has no images", so a card doesn't grow an image region once pictures arrive.
  const [loadingItems, setLoadingItems] = useState<Set<string>>(new Set());
  const imagesRef = useSyncedRef(images);
  const pageItemIdsRef = useRef<ReadonlySet<string>>(new Set());
  const hiddenIds = useHiddenIds();
  // Hidden here, never dropped from `images`, so an Undo at any moment finds its photograph.
  const shownImages = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(images).map(([itemId, entries]) => [
          itemId,
          withoutHidden(entries, hiddenIds),
        ]),
      ),
    [images, hiddenIds],
  );

  // Hands entries back rather than storing them, so the caller can settle its own state in one render.
  const fetchItemImages = useCallback(async (itemId: string) => {
    const listed = await listImagesForItems([itemId]);
    if (listed.error !== null) {
      console.error('Failed to list images', listed.error);
      return undefined;
    }
    const entryData = groupImageRows(listed.data).get(itemId) ?? new Map();
    const signed = await signEntries([[itemId, entryData]]);
    return signed[itemId];
  }, []);

  const applyImageRows = useCallback(
    async (itemIds: string[], rows: ImageListRow[]) => {
      const grouped = groupImageRows(rows);
      const perItem = itemIds.map(
        (itemId) => [itemId, grouped.get(itemId) ?? new Map()] as const,
      );
      const signed = await signEntries(perItem);

      // signEntries sets every key it is given, so spreading it last replaces exactly these items.
      setImages((previous) => ({ ...previous, ...signed }));
      setLoadingItems((previous) => withoutItems(previous, itemIds));
    },
    [],
  );

  // One query for the whole page, not one Storage round trip per item, so nothing gates the first photo.
  const refreshAllImages = useCallback(
    async (itemIds: string[]) => {
      if (itemIds.length === 0) return;
      setLoadingItems((previous) => new Set([...previous, ...itemIds]));
      const listed = await listImagesForItems(itemIds);
      if (listed.error !== null) {
        console.error('Failed to list images', listed.error);
        setImages((previous) => keepingShown(previous, itemIds));
        setLoadingItems((previous) => withoutItems(previous, itemIds));
        return;
      }
      await applyImageRows(itemIds, listed.data);
    },
    [applyImageRows],
  );

  // For the page now on screen, whose rows its read already carried: signing is all that's left.
  const showImages = useCallback(
    async (itemIds: string[], rows: ImageListRow[]) => {
      pageItemIdsRef.current = new Set(itemIds);
      setLoadingItems((previous) => new Set([...previous, ...itemIds]));
      await applyImageRows(itemIds, rows);
    },
    [applyImageRows],
  );

  // The carousel's top-up: signs the photographs past the card's plates only once someone opens them.
  const signAllFor = useCallback(
    async (itemId: string) => {
      const entries = imagesRef.current[itemId] ?? [];
      const signed = await signAllEntries([[itemId, entryDataOf(entries)]]);
      setImages(
        updatingItem(itemId, (shown) => mergeSigned(shown, signed[itemId])),
      );
    },
    [imagesRef],
  );

  useSignedUrlRefresh({ imagesRef, pageItemIdsRef, refreshAllImages });

  // A count, not a flag: a second photograph can be handed over while the first still compresses.
  const whilePending = useCallback(
    async <Result,>(
      itemId: string,
      work: () => Promise<Result>,
    ): Promise<Result> => {
      setPendingUploads((previous) => ({
        ...previous,
        [itemId]: (previous[itemId] ?? 0) + 1,
      }));
      try {
        return await work();
      } finally {
        setPendingUploads((previous) => {
          const remaining = previous[itemId] - 1;
          const next = { ...previous };
          if (remaining > 0) next[itemId] = remaining;
          else delete next[itemId];
          return next;
        });
      }
    },
    [],
  );

  // Released in the same synchronous run as whilePending's `finally`, so React batches both into one render.
  const showListed = useCallback(
    async (itemId: string) => {
      const entries = await fetchItemImages(itemId);
      if (entries)
        setImages((previous) => ({ ...previous, [itemId]: entries }));
    },
    [fetchItemImages],
  );

  const uploadImage = useCallback(
    (itemId: string, photo: PhotoUpload) =>
      whilePending(itemId, async () => {
        try {
          const stored = await storePhotoPair(itemId, photo);
          const { data, error } = await createImageRow(stored.row);
          if (error) throw error;
          indexInBackground(data.id, stored.thumbnail);
          await showListed(itemId);
        } catch (error: unknown) {
          toast.reportError(
            'upload image',
            error,
            uploadErrorMessage(error, t),
          );
        }
      }),
    [showListed, t, toast, whilePending],
  );

  // The new photograph takes the old one's place before the old bytes, then its row, go: a failure leaves two, never none.
  const replaceImage = useCallback(
    (itemId: string, image: ImageEntry, photo: PhotoUpload): Promise<boolean> =>
      whilePending(itemId, async () => {
        const id = idAfter(image.id);
        try {
          const added = await readImageCreatedAt(image.id);
          if (added.error) throw added.error;
          const stored = await storePhotoPair(itemId, photo);
          const { error } = await createImageRow({
            ...stored.row,
            id,
            created_at: added.data.created_at,
          });
          if (error) throw error;
          indexInBackground(id, stored.thumbnail);
        } catch (error: unknown) {
          toast.reportError(
            'replace image',
            error,
            uploadErrorMessage(error, t),
          );
          return false;
        }
        // The id is reused when an original that was kept is edited again, its first edit deleted.
        showAgain(id);
        // Stored by now, so a retry would only collide. A chosen cover moves on first; a failure keeps the original too.
        const moved = await moveItemCover({ itemId, from: image.id, to: id });
        const { error: keptBy } = moved.error
          ? moved
          : await removeObjectsThenRows({
              paths: entryPaths(image),
              deleteRows: () => deleteImageRow({ id: image.id, itemId }),
            });
        if (keptBy) {
          toast.reportError(
            'replace image',
            keptBy,
            t('item_list.replace_original_kept'),
          );
        }
        await showListed(itemId);
        return true;
      }),
    [showListed, t, toast, whilePending],
  );

  // The thumbnail is hidden on confirm; its bytes, then its row, go once the toast's undo window closes.
  const deleteImage = useCallback(
    async (itemId: string, image: ImageEntry) => {
      if (!(await confirm(t('item_list.confirm_delete_image')))) return;

      hideDeleted(image.id);
      toast.success(t('item_list.delete_image_success'), {
        onUndo: () => showAgain(image.id),
        onExpire: async () => {
          const { error } = await removeObjectsThenRows({
            paths: entryPaths(image),
            deleteRows: () => deleteImageRow({ id: image.id, itemId }),
          });
          if (!error) return;
          // Back even when only the row delete failed: the row still exists, and deleting it again works.
          toast.reportError(
            'delete image',
            error,
            t('item_list.delete_image_error'),
          );
          showAgain(image.id);
        },
      });

      // A delete moves the next photograph up, and one past the plates was never signed.
      const entries = imagesRef.current[itemId] ?? [];
      const plates = withoutHidden(entries, readHiddenIds()).slice(
        0,
        RENDERABLE_PLATES,
      );
      if (plates.every((entry) => entry.urlFull)) return;
      const signed = await signEntries([[itemId, entryDataOf(entries)]]);
      setImages(
        updatingItem(itemId, (shown) => mergeSigned(shown, signed[itemId])),
      );
    },
    [confirm, t, toast, imagesRef],
  );

  // The item row's cascade takes the images rows with it, so their paths are read before the delete.
  const captureItemImagePaths = useCallback(async (itemId: string) => {
    const listed = await listImagesForItems([itemId]);
    if (listed.error !== null) {
      throw new Error('Could not read image paths before delete', {
        cause: listed.error,
      });
    }
    return listed.data;
  }, []);

  // For an edit of one entry's photos made elsewhere: reordering them, say.
  const updateItemImages = useCallback(
    (itemId: string, update: (entries: ImageEntry[]) => ImageEntry[]) =>
      setImages(updatingItem(itemId, update)),
    [],
  );

  const forgetItemImages = useCallback((itemId: string) => {
    setImages((previous) => {
      const next = { ...previous };
      delete next[itemId];
      return next;
    });
  }, []);

  return {
    images: shownImages,
    loadingItems,
    refreshAllImages,
    showImages,
    signAllFor,
    uploadImage,
    replaceImage,
    deleteImage,
    captureItemImagePaths,
    updateItemImages,
    forgetItemImages,
    pendingUploads,
  };
}
