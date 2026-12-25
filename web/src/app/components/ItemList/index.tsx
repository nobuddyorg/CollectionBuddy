'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import type { PairLayout } from '../../data/categories';
import { useI18n } from '../../i18n/useI18n';
import ItemCreate from '../ItemCreate';
import { EntriesEmptyState } from './EntriesEmptyState';
import { PageSizeChoice } from './PageSizeChoice';
import { FilterChip } from './FilterChip';
import { Pagination } from './Pagination';
import { usePageSize } from './usePageSize';
import { ItemCard } from './ItemCard';
import { ModalImage } from './ModalImage';
import { GridSkeleton } from './Skeleton';
import { useItems } from './useItems';
import { useItemImages } from './useItemImages';
import { useItemMutations } from './useItemMutations';
import { useMakeCover } from './useMakeCover';
import { useCreateForm } from './useCreateForm';
import { ListStatus } from './ListStatus';
import { searchStatusFor } from './searchStatus';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { EditItemModal } from './EditItemModal';
import { MapModal } from './MapModal';
import CenteredModal from '../CenteredModal';
import { IconType } from '../Icon';
import LoadError from '../LoadError';
import { listViewFor } from './listView';
import type { ItemFormValues } from '../ItemForm';
import type { ImageEntry, ItemLite } from './types';
import { Toolbar } from './Toolbar';
import { useBackgroundRemovalPreference } from '../BackgroundRemoval/useBackgroundRemovalPreference';
import { useBackgroundRemovalUpload } from '../BackgroundRemoval/useBackgroundRemovalUpload';
import { BackgroundRemovalDialog } from '../BackgroundRemoval/BackgroundRemovalDialog';
import { loadLookupDialog } from '../Lookup/loadDialog';
import type { OpenEntry } from '../Lookup/LookupResults';

// Stable identity: a fresh [] per render would defeat ItemCard's reference-equality memo.
const EMPTY_IMAGES: ImageEntry[] = [];

// Loaded on the first lookup: a device that never turns the lookup on never downloads it.
const LookupDialog = dynamic(loadLookupDialog, { ssr: false });

export default function ItemList({
  categoryId,
  categoryName,
  canEdit,
  pairLayout,
  initialQuery = '',
  onOpenEntry,
}: {
  categoryId: string;
  categoryName: string;
  /** Viewer-role share: write controls hide (UX only; RLS authorizes), "New entry" stays disabled. */
  canEdit: boolean;
  /** The collection's choice for a card of two photographs. */
  pairLayout?: PairLayout;
  /** The search a lookup's "Open" starts with; the list is keyed afresh for each. */
  initialQuery?: string;
  onOpenEntry: (target: OpenEntry) => void;
}) {
  const { t } = useI18n();

  const [isLookupOpen, setLookupOpen] = useState(false);

  const [query, setQuery] = useState(initialQuery);
  const debouncedQuery = useDebouncedValue(query, 200).trim();

  const [mapOpen, setMapOpen] = useState(false);
  // A map pin's exact place text, '' for every place; the list is keyed by collection, so a switch clears it.
  const [place, setPlace] = useState('');
  // A card's tag, matched exactly, '' for every tag; cleared like the place.
  const [tag, setTag] = useState('');
  const { pageSize, setPageSize } = usePageSize();

  const {
    items,
    pageImages,
    total,
    loading,
    loadFailed,
    page,
    setPage,
    totalPages,
    reload,
    setItems,
  } = useItems(categoryId, debouncedQuery, pageSize, { place, tag });
  const searchStatus = searchStatusFor(debouncedQuery, total);

  const {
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
  } = useItemImages();
  const makeCover = useMakeCover({ updateItemImages, refreshAllImages });
  const backgroundRemoval = useBackgroundRemovalUpload(uploadImage);
  const { pickPhotos } = backgroundRemoval;
  const createForm = useCreateForm(({ id, photos }) => {
    // The photo the form was opened with or given, carried into the new entry.
    if (photos.length > 0) pickPhotos(id, photos);
    // New entries sort to page 1: setPage(1) fetches on its own; already there, only a reload does.
    if (page !== 1) setPage(1);
    else void reload();
  });
  const { enabled: removesBackgrounds } = useBackgroundRemovalPreference();
  // Once per page read, not per change of `items`: a delete or its Undo must not bring back the rows read then.
  useEffect(() => {
    if (!pageImages?.itemIdsKey) return;
    void showImages(pageImages.itemIdsKey.split(','), pageImages.rows);
  }, [pageImages, showImages]);

  const { saveEdit, isSaving, removeItem } = useItemMutations({
    setItems,
    reload,
    captureItemImagePaths,
    forgetItemImages,
  });

  const [editingItem, setEditingItem] = useState<ItemLite | null>(null);
  // An index into the entry's images, not a URL: the carousel reaches photographs the strip never showed.
  const [modalState, setModalState] = useState<{
    itemId: string;
    index: number;
  } | null>(null);
  const modalImages = modalState ? images[modalState.itemId] : [];
  // Its last photograph deleted: closed for good, or an Undo or a new upload would pop the viewer back open.
  if (modalState && modalImages.length === 0) setModalState(null);
  const editImages = editingItem
    ? (images[editingItem.id] ?? EMPTY_IMAGES)
    : EMPTY_IMAGES;
  // The carousel and the edit form show every photograph, also those past the card's plates.
  const fullyShownId = modalState?.itemId ?? editingItem?.id;
  const needsSigning = [...modalImages, ...editImages].some(
    (image) => !image.urlFull,
  );
  useEffect(() => {
    if (fullyShownId && needsSigning) void signAllFor(fullyShownId);
  }, [fullyShownId, needsSigning, signAllFor]);
  const modalItemTitle = modalState
    ? (items.find((item) => item.id === modalState.itemId)?.title ?? '')
    : '';

  const closeEdit = () => setEditingItem(null);
  const handleEditSubmit = async (values: ItemFormValues) => {
    const { id } = editingItem!;
    if (!(await saveEdit(id, values))) return;
    // Another entry may have been opened while this one saved; its form stays.
    setEditingItem((current) => (current?.id === id ? null : current));
  };

  const view = listViewFor({
    itemCount: items.length,
    total,
    loading,
    loadFailed,
  });

  return (
    <div className="space-y-4">
      <Toolbar
        query={query}
        onQueryChange={setQuery}
        canEdit={canEdit}
        onNewEntry={() => createForm.open()}
        onOpenMap={() => setMapOpen(true)}
        onOpenLookup={() => setLookupOpen(true)}
      />

      {(place || tag) && (
        <div className="flex flex-wrap gap-2">
          {place && (
            <FilterChip
              testId="place-filter"
              icon={IconType.Gps}
              label={t('item_list.place_filter_label')}
              clearLabel={t('item_list.place_filter_clear')}
              name={place}
              onClear={() => setPlace('')}
            />
          )}
          {tag && (
            <FilterChip
              testId="tag-filter"
              icon={IconType.Tag}
              label={t('item_list.tag_filter_label')}
              clearLabel={t('item_list.tag_filter_clear')}
              name={tag}
              onClear={() => setTag('')}
            />
          )}
        </div>
      )}

      <ListStatus
        settled={!loading && !loadFailed}
        search={searchStatus.kind}
        filtered={Boolean(place || tag)}
        total={total}
        page={page}
        totalPages={totalPages}
      />

      {view === 'skeleton' && <GridSkeleton />}

      {view === 'loadError' && (
        <LoadError
          testId="entries-load-error"
          title={t('item_list.load_error_title')}
          busy={loading}
          onRetry={() => void reload()}
        />
      )}

      {view === 'empty' && (
        <EntriesEmptyState
          query={debouncedQuery}
          searchActive={searchStatus.kind === 'active'}
          place={place}
          tag={tag}
          canEdit={canEdit}
          onClearSearch={() => setQuery('')}
        />
      )}

      {view === 'grid' && (
        <ul
          aria-busy={loading}
          aria-labelledby="entries-heading"
          className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-4 transition-opacity ${loading ? 'opacity-60' : ''}`}
        >
          {items.map((item, index) => (
            <ItemCard
              key={item.id}
              item={item}
              images={images[item.id] ?? EMPTY_IMAGES}
              pendingUploads={pendingUploads[item.id] ?? 0}
              imagesLoading={loadingItems.has(item.id)}
              onUpload={(files) => backgroundRemoval.pickPhotos(item.id, files)}
              onEditItem={() => setEditingItem(item)}
              onDeleteItem={() => void removeItem(item.id)}
              onDeleteImage={(image) => void deleteImage(item.id, image)}
              onSelectTag={setTag}
              onOpenModal={(imageIndex) =>
                setModalState({ itemId: item.id, index: imageIndex })
              }
              // The grid is at most 3 wide, so the LCP candidate is always among the first three.
              priority={index < 3}
              readOnly={!canEdit}
              pairLayout={pairLayout}
            />
          ))}
        </ul>
      )}

      <Pagination page={page} setPage={setPage} totalPages={totalPages} />
      <PageSizeChoice
        pageSize={pageSize}
        total={total}
        onChange={setPageSize}
      />

      <ModalImage
        images={modalImages}
        index={modalState ? modalState.index : null}
        itemTitle={modalItemTitle}
        onIndexChange={(index) =>
          setModalState((previous) => ({ ...previous!, index }))
        }
        onClose={() => setModalState(null)}
        onDelete={(image) => void deleteImage(modalState!.itemId, image)}
        offerRemoveBackground={removesBackgrounds}
        onEdit={(image, photo) =>
          replaceImage(modalState!.itemId, image, photo)
        }
        // The viewer follows the photo to the front, where it now is.
        onMakeCover={(image) => {
          void makeCover(modalState!.itemId, image);
          setModalState({ itemId: modalState!.itemId, index: 0 });
        }}
        busy={modalState ? (pendingUploads[modalState.itemId] ?? 0) > 0 : false}
        readOnly={!canEdit}
      />

      {isLookupOpen && (
        <LookupDialog
          onClose={() => setLookupOpen(false)}
          canAdd={canEdit}
          onOpenEntry={onOpenEntry}
          onAddAsNew={(photo) => createForm.open([photo])}
        />
      )}

      <BackgroundRemovalDialog
        pending={backgroundRemoval.pending}
        onChoose={backgroundRemoval.choose}
      />

      <EditItemModal
        open={editingItem !== null}
        categoryId={categoryId}
        categoryName={categoryName}
        item={editingItem}
        images={editImages}
        isSaving={isSaving}
        onOpenChange={closeEdit}
        onSubmit={(values) => void handleEditSubmit(values)}
      />

      <MapModal
        categoryId={categoryId}
        search={debouncedQuery}
        canEdit={canEdit}
        open={mapOpen}
        onOpenChange={setMapOpen}
        onShowPlace={setPlace}
      />

      <CenteredModal
        open={createForm.isOpen}
        onOpenChange={createForm.guardedClose}
        title={t('item_create.new_entry')}
        size="full-on-phone"
      >
        <ItemCreate
          categoryId={categoryId}
          categoryName={categoryName}
          onCreated={createForm.handleCreated}
          onCancel={createForm.guardedClose}
          photos={createForm.photos}
          onPhotosChange={createForm.setPhotos}
          onDirtyChange={createForm.setDirty}
        />
      </CenteredModal>
    </div>
  );
}
