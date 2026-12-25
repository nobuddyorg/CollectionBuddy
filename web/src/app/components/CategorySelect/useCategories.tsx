'use client';

import { useCallback, useRef, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { restoreAt } from '../../lib/optimistic';
import { useRequestSequence } from '../../lib/useRequestSequence';
import { useSyncedRef } from '../../lib/useSyncedRef';
import { useToast } from '../Toast/ToastProvider';
import { isQuotaExceeded } from '../../data/quota';
import {
  createCategory as createCategoryRow,
  deleteCategory as deleteCategoryRow,
  listCategories,
  listItemIdsForCategory,
  listItemIdsLinkedElsewhere,
  renameCategory as renameCategoryRow,
  setCategoryPairLayout,
} from '../../data/categories';
import { listImagePathsForCategory } from '../../data/images';
import { objectPathsOf, removeObjectsThenRows } from '../../data/imageRemoval';
import type { CategorySummary, PairLayout } from '../../data/categories';

export type UseCategories = ReturnType<typeof useCategories>;

async function listOrphanedImagePaths(categoryId: string): Promise<string[]> {
  // Which items the delete orphans must be read before the row goes: the cascade takes item_categories.
  const { data: links, error: linksError } =
    await listItemIdsForCategory(categoryId);
  if (linksError) {
    throw new Error('Could not list items for category', {
      cause: linksError,
    });
  }
  const itemIds = Array.from(new Set(links ?? []));
  if (itemIds.length === 0) return [];

  const { data: stillLinked, error: linkedError } =
    await listItemIdsLinkedElsewhere({
      itemIds,
      excludingCategoryId: categoryId,
    });
  if (linkedError) {
    // An incomplete answer must abort the whole delete, not read as "nothing else links these".
    throw new Error('Could not check items linked elsewhere', {
      cause: linkedError,
    });
  }
  const keep = new Set(stillLinked);
  const orphaned = new Set(itemIds.filter((itemId) => !keep.has(itemId)));
  if (orphaned.size === 0) return [];

  // Read before the row delete: the cascade would drop these rows and the paths with them.
  const listed = await listImagePathsForCategory(categoryId);
  if (listed.error !== null) {
    throw new Error('Could not read images for orphaned items', {
      cause: listed.error,
    });
  }
  return listed.data
    .filter((row) => orphaned.has(row.item_id))
    .flatMap(objectPathsOf);
}

// Owned by the page, which decides what renders below the strip once the categories have arrived.
export function useCategories() {
  const { t } = useI18n();
  const toast = useToast();
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const shownCategories = useSyncedRef(categories);
  // Starts true: an initial false flashed the "no categories" state before the first fetch.
  const [isLoading, setIsLoading] = useState(true);
  // Kept apart from an empty list: a failed load must not read as a collector who has no collections.
  const [loadFailed, setLoadFailed] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [isSavingPairLayout, setIsSavingPairLayout] = useState(false);
  // Hidden until their undo window closes: until then every listing still carries them.
  const pendingDeletes = useRef(new Set<string>());
  // Every auth event reloads, in no guaranteed order; gated so an older response never clobbers a newer one.
  const { next, isCurrent } = useRequestSequence();

  const reload = useCallback(async () => {
    const mySequence = next();
    setIsLoading(true);
    try {
      const { data, error } = await listCategories();
      if (error) throw error;
      const list = (data ?? []).filter(
        (category) => !pendingDeletes.current.has(category.id),
      );
      if (isCurrent(mySequence)) {
        setCategories(list);
        setLoadFailed(false);
      }
      return list;
    } catch (error) {
      // Logged even for a superseded request; only the message is gated.
      console.error(error);
      if (isCurrent(mySequence)) {
        setLoadFailed(true);
        const message = t('category_select.load_error');
        // Only spoken where there is nothing on screen: the page says so in the collections' place, and that stays.
        if (shownCategories.current.length > 0) toast.error(message);
        else toast.announce(message);
      }
      return [];
    } finally {
      if (isCurrent(mySequence)) setIsLoading(false);
    }
  }, [t, toast, next, isCurrent, shownCategories]);

  const createCategory = useCallback(
    async (name: string) => {
      if (!name || isCreating) return null;
      setIsCreating(true);
      try {
        const { data, error } = await createCategoryRow(name);
        if (error) throw error;
        await reload();
        return data;
      } catch (error) {
        toast.reportError(
          'create category',
          error,
          isQuotaExceeded(error)
            ? t('category_select.create_quota_error')
            : t('category_select.create_error'),
        );
        return null;
      } finally {
        setIsCreating(false);
      }
    },
    [reload, t, isCreating, toast],
  );

  const renameCategory = useCallback(
    async (id: string, name: string) => {
      const trimmed = name.trim();
      if (!id || !trimmed || isRenaming) return;
      setIsRenaming(true);
      try {
        const { data, error } = await renameCategoryRow(id, trimmed);
        if (error) throw error;
        // Merge the row the DB returned, not the value sent: a trigger normalises the name.
        setCategories((previous) =>
          previous.map((category) =>
            category.id === id ? { ...category, ...data } : category,
          ),
        );
        toast.success(t('category_select.rename_success'));
      } catch (error) {
        toast.reportError(
          'rename category',
          error,
          t('category_select.rename_error'),
        );
      } finally {
        setIsRenaming(false);
      }
    },
    [t, isRenaming, toast],
  );

  // No toast on success: the pressed button and the cards show it.
  const changePairLayout = useCallback(
    async (id: string, layout: PairLayout) => {
      setIsSavingPairLayout(true);
      try {
        const { data, error } = await setCategoryPairLayout(id, layout);
        if (error) throw error;
        setCategories((previous) =>
          previous.map((category) =>
            category.id === id ? { ...category, ...data } : category,
          ),
        );
      } catch (error) {
        toast.reportError(
          'change pair layout',
          error,
          t('category_select.pair_layout_error'),
        );
      } finally {
        setIsSavingPairLayout(false);
      }
    },
    [t, toast],
  );

  // Shared with useCategoryRemoval's onLeave, which needs the same optimistic hide for a share removal.
  const optimisticRemove = useCallback(
    (id: string): (() => void) | null => {
      const index = categories.findIndex((category) => category.id === id);
      const snapshot = categories[index];
      if (!snapshot) return null;
      setCategories((previous) =>
        previous.filter((category) => category.id !== id),
      );
      return () =>
        setCategories((previous) =>
          restoreAt({ list: previous, index, item: snapshot }),
        );
    },
    [categories],
  );

  const deleteCategory = useCallback(
    (id: string, options?: { onRestore?: () => void }) => {
      if (!id || isDeleting) return;
      const restore = optimisticRemove(id);
      if (!restore) return;
      pendingDeletes.current.add(id);
      const restoreAndNotify = () => {
        pendingDeletes.current.delete(id);
        restore();
        options?.onRestore?.();
      };

      toast.success(t('category_select.delete_success'), {
        onUndo: restoreAndNotify,
        onExpire: async () => {
          setIsDeleting(true);
          try {
            const paths = await listOrphanedImagePaths(id);
            const { error } = await removeObjectsThenRows({
              paths,
              deleteRows: () => deleteCategoryRow(id),
            });
            if (error) throw error;
            pendingDeletes.current.delete(id);
            await reload();
          } catch (error) {
            toast.reportError(
              'delete category',
              error,
              t('category_select.delete_error'),
            );
            restoreAndNotify();
          } finally {
            setIsDeleting(false);
          }
        },
      });
    },
    [isDeleting, optimisticRemove, reload, t, toast],
  );

  return {
    categories,
    isLoading,
    loadFailed,
    isCreating,
    isDeleting,
    isRenaming,
    isSavingPairLayout,
    reload,
    createCategory,
    renameCategory,
    changePairLayout,
    deleteCategory,
    optimisticRemove,
  };
}
