'use client';

import { useCallback, useRef, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import {
  photoBackdropClass,
  usePhotoBackdrop,
} from '../../lib/usePhotoBackdrop';
import { Portal } from '../CenteredModal/Portal';
import { useFocusTrap } from '../CenteredModal/useFocusTrap';
import { useInertBackground } from '../CenteredModal/useInertBackground';
import { useLockBodyScroll } from '../CenteredModal/useLockBodyScroll';
import { useTopmostKeydown } from '../CenteredModal/useTopmostKeydown';
import Icon, { IconType } from '../Icon';
import type { ImageEntry } from './types';
import { StatusSpinner } from '../ui/Spinner';
import type { PhotoUpload } from '../../data/photoType';
import { StoredEditControls, StoredEditPreview } from './StoredEditControls';
import { RotationControls } from './RotationControls';
import { EditSessionControls } from './EditSessionControls';
import type { SessionState } from './useEditSession';
import { bottomReserve, shownPhotoOf, usePhotoEdits } from './usePhotoEdits';
import { ViewerPhoto, type Shown } from './ViewerPhoto';
import { ViewerTools } from './ViewerTools';
import { useEditMenu } from './useEditMenu';
import { AdjustControls } from './AdjustControls';
import { ManualCropControls } from './ManualCropControls';
import { ManualCropView } from './ManualCropView';

export function ModalImage({
  images,
  index,
  itemTitle,
  onIndexChange,
  onClose,
  onDelete,
  offerRemoveBackground = false,
  onEdit = async () => {},
  onMakeCover = () => {},
  busy = false,
  readOnly = false,
}: {
  /** Every photograph of the entry, not just the ones a strip cell had room for. */
  images: ImageEntry[];
  /** Position within `images` to show, or `null` while closed. */
  index: number | null;
  itemTitle: string;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onDelete: (image: ImageEntry) => void;
  /** Only where this browser opted in to background removal, and only to an editor. */
  offerRemoveBackground?: boolean;
  /** Saves an edit session's photo, however many edits made it, in the photo's place. */
  onEdit?: (image: ImageEntry, photo: PhotoUpload) => Promise<void>;
  /** Makes the shown photo its entry's cover; not offered on the cover itself, the first. */
  onMakeCover?: (image: ImageEntry) => void;
  busy?: boolean;
  /** Shared category: no delete control in the carousel either. */
  readOnly?: boolean;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);

  const count = images.length;
  // Clamped here, not by the caller: deleting the shown photograph shifts `images` under the same index.
  const clampedIndex =
    index !== null && count > 0
      ? Math.min(Math.max(index, 0), count - 1)
      : null;
  const open = clampedIndex !== null;
  const current = open ? images[clampedIndex] : null;

  const editToggleRef = useRef<HTMLButtonElement>(null);
  const goTo = useCallback(
    (position: number) => {
      onIndexChange(((position % count) + count) % count);
    },
    [count, onIndexChange],
  );

  // Swipe is the touch equivalent of Previous/Next, which cover content on a narrow screen.
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const SWIPE_THRESHOLD_PX = 50;
  // Set when a touch just navigated, so the synthetic click after touchend doesn't close the modal.
  const suppressImageClickRef = useRef(false);
  // The chosen backdrop behind a cut-out's see-through background; not behind a failed photo's alt text.
  const [shown, setShown] = useState<Shown>({ path: '', width: 0, height: 0 });
  const { backdrop } = usePhotoBackdrop();
  const edits = usePhotoEdits({ current, onSave: onEdit });
  const { session, sessionState, rotation, storedEdit, manualCrop, adjust } =
    edits;
  const { draft, edit, crop, adjustDraft } = edits.open;
  // An open session holds the viewer: no paging, delete or cover until it is saved or left.
  const editing = sessionState.kind !== 'closed';
  const sessionShown = editing && !edits.toolOpen;
  const menu = useEditMenu(sessionState);
  const editsExpanded = sessionShown && menu.open;
  const photo = current ? shownPhotoOf(current, sessionState) : null;
  // Framed over the photo as shown, so only once it has loaded, at its size.
  const photoShown = photo !== null && shown.path === photo.key;
  const cropByHand = (image: ImageEntry) =>
    edits.tools.cropByHand(image, { width: shown.width, height: shown.height });
  const close = async () => {
    if (await edits.leave()) onClose();
  };
  const leaveSession = async () => {
    if (await edits.leave()) editToggleRef.current?.focus();
  };

  const onTouchStart = useCallback((event: React.TouchEvent) => {
    const touch = event.touches[0];
    touchStartRef.current = touch
      ? { x: touch.clientX, y: touch.clientY }
      : null;
  }, []);

  const onTouchEnd = useCallback(
    (event: React.TouchEvent) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      suppressImageClickRef.current = false;
      if (!start || count < 2 || clampedIndex === null || editing) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const deltaX = touch.clientX - start.x;
      const deltaY = touch.clientY - start.y;
      // Horizontal enough to be a swipe rather than a vertical wobble or pinch.
      if (
        Math.abs(deltaX) < SWIPE_THRESHOLD_PX ||
        Math.abs(deltaX) < Math.abs(deltaY)
      ) {
        return;
      }
      suppressImageClickRef.current = true;
      goTo(deltaX < 0 ? clampedIndex + 1 : clampedIndex - 1);
    },
    [count, clampedIndex, editing, goTo],
  );

  useLockBodyScroll(open);
  useFocusTrap({ open, containerRef: panelRef });
  useInertBackground(open);

  // One layer for Escape and the arrows alike, so a confirm raised on top takes all three.
  // While editing, Escape ends the open tool, then the session, and the arrows belong to the rotation's slider.
  useTopmostKeydown(open, (event) => {
    if (editing) {
      if (event.key !== 'Escape') return;
      if (edits.toolOpen) edits.cancelTools();
      else void leaveSession();
    } else if (event.key === 'Escape') void close();
    else if (count > 1 && event.key === 'ArrowLeft') goTo(clampedIndex! - 1);
    else if (count > 1 && event.key === 'ArrowRight') goTo(clampedIndex! + 1);
  });

  if (!current || clampedIndex === null) return null;

  const alt = t('item_list.image_alt', {
    title: itemTitle,
    position: clampedIndex + 1,
  });

  return (
    <Portal>
      <div
        ref={panelRef}
        role="dialog"
        data-testid="image-viewer"
        aria-modal="true"
        aria-label={t('item_list.image_viewer_label')}
        className="fixed inset-0 z-modal bg-background/95 backdrop-blur"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {/* Pinned to the corner: stacked under a max-h-full image it landed past the bottom of the overlay. */}
        <button
          data-testid="close-image"
          onClick={() => void close()}
          className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 z-10 w-11 h-11 flex items-center justify-center rounded-sm text-foreground hover:bg-muted transition-colors"
          title={t('common.close')}
          aria-label={t('common.close')}
        >
          <Icon icon={IconType.Close} className="w-5 h-5" />
        </button>

        {!readOnly && (
          <ViewerTools
            image={current}
            actions={{
              delete: onDelete,
              removeBackground: edits.tools.removeBackground,
              rotate: edits.tools.rotate,
              makeCover: onMakeCover,
              cropToItem: edits.tools.cropToItem,
              cropByHand,
              adjust: edits.tools.adjust,
            }}
            offerRemoveBackground={offerRemoveBackground}
            isCover={clampedIndex === 0}
            disabled={busy || editing}
            photoShown={photoShown}
            edits={{
              expanded: editsExpanded,
              toggle: () => {
                if (editsExpanded) return void leaveSession();
                menu.show();
                if (!editing) void session.start(current);
              },
              disabled: busy || edits.toolOpen || isSaving(sessionState),
              ready: !busy && sessionState.kind === 'open',
            }}
            toggleRef={editToggleRef}
          />
        )}

        {draft.kind === 'editing' && (
          <RotationControls draft={draft} actions={rotation} busy={busy} />
        )}
        {edit.kind !== 'closed' && (
          <StoredEditControls
            edit={edit}
            actions={storedEdit}
            busy={busy}
            cropByHand={{
              start: () => cropByHand(current),
              ready: photoShown,
            }}
          />
        )}
        {crop.kind === 'framing' && (
          <ManualCropControls crop={crop} actions={manualCrop} busy={busy} />
        )}
        {adjustDraft.kind === 'adjusting' && (
          <AdjustControls draft={adjustDraft} actions={adjust} busy={busy} />
        )}
        {sessionShown && (
          <EditSessionControls
            state={sessionState}
            actions={{ ...session, cancel: () => void leaveSession() }}
            busy={busy}
          />
        )}

        {count > 1 && !editing && (
          // One bar on every pointer type: hover-only edge buttons sat over the photograph on touch screens.
          <div
            aria-live="polite"
            className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-10 -translate-x-1/2 flex items-center gap-3"
          >
            <button
              data-testid="previous-image"
              onClick={() => goTo(clampedIndex - 1)}
              className="min-w-11 min-h-11 flex items-center justify-center rounded-sm text-foreground hover:bg-muted transition-colors"
              title={t('item_list.previous_image')}
              aria-label={t('item_list.previous_image')}
            >
              <Icon icon={IconType.ChevronLeft} className="w-4 h-4" />
            </button>

            <span
              data-testid="image-position"
              className="font-label text-xs text-muted-foreground"
            >
              {t('item_list.image_position', {
                current: clampedIndex + 1,
                total: count,
              })}
            </span>

            <button
              data-testid="next-image"
              onClick={() => goTo(clampedIndex + 1)}
              className="min-w-11 min-h-11 flex items-center justify-center rounded-sm text-foreground hover:bg-muted transition-colors"
              title={t('item_list.next_image')}
              aria-label={t('item_list.next_image')}
            >
              <Icon icon={IconType.ChevronRight} className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* pb reserves the bottom bar, or the open tool's panel, plus safe area, so a tall photo's edge sits above it. */}
        <div
          className={`absolute inset-0 flex items-center justify-center p-4 pt-16 ${bottomReserve(edits.open, sessionState)}`}
          // The preview sizes itself in container units: no measuring, and it follows a resize.
          style={{ containerType: 'size' }}
        >
          {edit.kind === 'ready' && (
            <StoredEditPreview
              edit={edit}
              backdropClass={photoBackdropClass(backdrop)}
            />
          )}
          {crop.kind === 'framing' && photo && current.urlFull && (
            <ManualCropView
              photo={photo}
              alt={alt}
              crop={crop}
              actions={manualCrop}
              backdropClass={photoBackdropClass(backdrop)}
            />
          )}
          {edit.kind !== 'ready' &&
            crop.kind === 'closed' &&
            photo &&
            current.urlFull && (
              <ViewerPhoto
                key={photo.key}
                photo={photo}
                alt={alt}
                draft={draft}
                adjust={adjustDraft}
                shown={shown}
                backdropClass={photoBackdropClass(backdrop)}
                onLoad={(loaded) =>
                  setShown({
                    path: photo.key,
                    width: loaded.naturalWidth,
                    height: loaded.naturalHeight,
                  })
                }
                onClick={() => {
                  if (suppressImageClickRef.current) {
                    suppressImageClickRef.current = false;
                    return;
                  }
                  if (!editing) void close();
                }}
              />
            )}
          {/* Past the card's plates, this photograph is signed only now. */}
          {!current.urlFull && (
            <StatusSpinner size="lg" label={t('common.loading')} />
          )}
        </div>
      </div>
    </Portal>
  );
}

function isSaving(state: SessionState): boolean {
  return state.kind === 'open' && state.saving;
}
