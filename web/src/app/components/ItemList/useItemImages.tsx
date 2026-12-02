'use client';
import { useCallback, useRef, useState } from 'react';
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
  RENDERABLE_PLATES,
  signAllEntries,
  signEntries,
  withoutRows,
} from './imageEntries';
import type { PhotoUpload } from '../../data/photoType';
import { idAfter } from '../../lib/idAfter';
import { restoreAt } from '../../lib/optimistic';
import { useSyncedRef } from '../../lib/useSyncedRef';
import { storePhotoPair } from './storePhoto';
import { indexInBackground } from '../Lookup/indexInBackground';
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
  // Like useItemMutations' list, and kept after the commit: a listing in flight may still carry the row.
  const pendingDeleteIds = useRef(new Set<string>());

  // Hands entries back rather than storing them, so the caller can settle its own state in one render.
  const fetchItemImages = useCallback(async (itemId: string) => {
    const listed = await listImagesForItems([itemId]);
    if (listed.error !== null) {
      console.error('Failed to list images', listed.error);
      return undefined;
    }
    const grouped = groupImageRows(
      withoutRows(listed.data, pendingDeleteIds.current),
    );
    const entryData = grouped.get(itemId) ?? new Map();
    const signed = await signEntries([[itemId, entryData]]);
    return signed[itemId];
  }, []);

  const applyImageRows = useCallback(
    async (itemIds: string[], rows: ImageListRow[]) => {
      const grouped = groupImageRows(
        withoutRows(rows, pendingDeleteIds.current),
      );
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

  // For rows the page read already carried: signing is all that's left.
  const showImages = useCallback(
    async (itemIds: string[], rows: ImageListRow[]) => {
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
      setImages((previous) => ({ ...previous, ...signed }));
    },
    [imagesRef],
  );

  useSignedUrlRefresh(imagesRef, refreshAllImages);

  // A count, not a flag: a second photograph can be handed over while the first still compresses.
  const whilePending = useCallback(
    async (itemId: string, work: () => Promise<void>) => {
      setPendingUploads((previous) => ({
        ...previous,
        [itemId]: (previous[itemId] ?? 0) + 1,
      }));
      try {
        await work();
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
    (itemId: string, image: ImageEntry, photo: PhotoUpload) =>
      whilePending(itemId, async () => {
        try {
          const added = await readImageCreatedAt(image.id);
          if (added.error) throw added.error;
          const id = idAfter(image.id);
          const stored = await storePhotoPair(itemId, photo);
          const { error } = await createImageRow({
            ...stored.row,
            id,
            created_at: added.data.created_at,
          });
          if (error) throw error;
          indexInBackground(id, stored.thumbnail);
          // A chosen cover stays the cover in its new form; a failure here keeps the original too.
          const moved = await moveItemCover({ itemId, from: image.id, to: id });
          if (moved.error) throw moved.error;
          const removed = await removeObjectsThenRows({
            paths: entryPaths(image),
            deleteRows: () => deleteImageRow({ id: image.id, itemId }),
          });
          if (removed.error) {
            toast.reportError(
              'replace image',
              removed.error,
              t('item_list.replace_original_kept'),
            );
          }
          await showListed(itemId);
        } catch (error: unknown) {
          toast.reportError(
            'replace image',
            error,
            uploadErrorMessage(error, t),
          );
        }
      }),
    [showListed, t, toast, whilePending],
  );

  // The thumbnail goes on confirm; its bytes, then its row, go once the toast's undo window closes.
  const deleteImage = useCallback(
    async (itemId: string, image: ImageEntry) => {
      if (!(await confirm(t('item_list.confirm_delete_image')))) return;

      const shown = imagesRef.current[itemId] ?? [];
      const index = shown.findIndex((entry) => entry.id === image.id);
      const remaining = shown.filter((entry) => entry.id !== image.id);
      pendingDeleteIds.current.add(image.id);
      setImages((previous) => ({
        ...previous,
        [itemId]: (previous[itemId] || []).filter(
          (entry) => entry.id !== image.id,
        ),
      }));

      const restore = () => {
        pendingDeleteIds.current.delete(image.id);
        setImages(
          updatingItem(itemId, (list) =>
            restoreAt({ list, index, item: image }),
          ),
        );
      };

      toast.success(t('item_list.delete_image_success'), {
        onUndo: restore,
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
          restore();
        },
      });

      // A delete moves the next photograph up, and one past the plates was never signed.
      if (
        remaining.slice(0, RENDERABLE_PLATES).some((entry) => !entry.urlFull)
      ) {
        const signed = await signEntries([[itemId, entryDataOf(remaining)]]);
        const signedById = new Map(
          signed[itemId].map((entry) => [entry.id, entry]),
        );
        // Merged by id, not replaced, so an Undo pressed while signing keeps its photograph.
        setImages(
          updatingItem(itemId, (entries) =>
            entries.map((entry) => signedById.get(entry.id) ?? entry),
          ),
        );
      }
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
    images,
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
