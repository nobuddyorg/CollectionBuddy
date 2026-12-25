'use client';

import { useId, type Ref } from 'react';

import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';
import type { ImageEntry } from './types';

/** What each tool does to the shown photo; the viewer decides which are open to whom. */
export type ToolActions = {
  delete: (image: ImageEntry) => void;
  removeBackground: (image: ImageEntry) => void;
  rotate: (image: ImageEntry) => void;
  makeCover: (image: ImageEntry) => void;
  cropToItem: (image: ImageEntry) => void;
  cropByHand: (image: ImageEntry) => void;
  adjust: (image: ImageEntry) => void;
};

/** An editor's tools for the shown photo, top left: delete, Edit with the edits of its session behind it, and making it the cover. */
export function ViewerTools({
  image,
  actions,
  offerRemoveBackground,
  isCover,
  disabled,
  photoShown,
  edits,
  toggleRef,
}: {
  image: ImageEntry;
  actions: ToolActions;
  /** The two tools that need background removal's model, opted in to on this browser. */
  offerRemoveBackground: boolean;
  /** The cover is the first photo; it cannot be made the cover again. */
  isCover: boolean;
  /** Delete and Make cover, which wait while the photo is being edited. */
  disabled: boolean;
  /** A hand-drawn crop is drawn over the photo, so it waits until the photo has loaded. */
  photoShown: boolean;
  /** Whether the edits show under Edit, Edit's own click and state, and whether the session's photo is read for them. */
  edits: {
    expanded: boolean;
    toggle: () => void;
    disabled: boolean;
    ready: boolean;
  };
  /** Edit itself, where focus goes back when the edits close by key. */
  toggleRef: Ref<HTMLButtonElement>;
}) {
  const { t } = useI18n();
  const groupId = useId();
  const tool = ({
    testId,
    label,
    icon,
    run,
  }: {
    testId: string;
    label: string;
    icon: IconType;
    run: (image: ImageEntry) => void;
  }) => (
    <button
      data-testid={testId}
      onClick={() => run(image)}
      disabled={disabled}
      className={TOOL_CLASSES}
      title={label}
      aria-label={label}
    >
      <Icon icon={icon} className="w-5 h-5" />
    </button>
  );
  const edit = ({
    testId,
    label,
    icon,
    run,
    waiting = false,
  }: {
    testId: string;
    label: string;
    icon: IconType;
    run: (image: ImageEntry) => void;
    /** Shown, but not yet usable. */
    waiting?: boolean;
  }) => (
    <button
      data-testid={testId}
      onClick={() => run(image)}
      disabled={!edits.ready || waiting}
      className={EDIT_CLASSES}
    >
      <Icon icon={icon} className="w-5 h-5 shrink-0" />
      {label}
    </button>
  );

  return (
    <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-10 flex h-12 items-center gap-1">
      {/* The only delete control for photographs past the strip; trash, not a second X beside Close. */}
      {tool({
        testId: 'delete-image',
        label: t('item_list.delete_image'),
        icon: IconType.Trash,
        run: actions.delete,
      })}
      <div className="relative">
        <button
          ref={toggleRef}
          data-testid="edit-photo"
          onClick={edits.toggle}
          disabled={edits.disabled}
          aria-expanded={edits.expanded}
          aria-controls={edits.expanded ? groupId : undefined}
          className={`${TOOL_CLASSES} ${edits.expanded ? 'bg-muted' : ''}`}
          title={t('item_list.edit_photo')}
          aria-label={t('item_list.edit_photo')}
        >
          <Icon icon={IconType.Edit} className="w-5 h-5" />
        </button>
        {edits.expanded && (
          <div
            id={groupId}
            role="group"
            data-testid="edit-tools"
            aria-label={t('item_list.edit_tools_label')}
            className="absolute left-0 top-full mt-1 flex w-max max-w-[calc(100vw-4.5rem)] flex-col rounded-sm bg-card/95 p-1 shadow-lg ring-1 ring-control-border/60"
          >
            {offerRemoveBackground &&
              edit({
                testId: 'remove-background-image',
                label: t('item_list.remove_background'),
                icon: IconType.Scissors,
                run: actions.removeBackground,
              })}
            {offerRemoveBackground &&
              edit({
                testId: 'crop-image',
                label: t('item_list.crop'),
                icon: IconType.Crop,
                run: actions.cropToItem,
              })}
            {edit({
              testId: 'crop-by-hand',
              label: t('item_list.crop_by_hand'),
              icon: IconType.CropFrame,
              run: actions.cropByHand,
              waiting: !photoShown,
            })}
            {edit({
              testId: 'rotate-image',
              label: t('item_list.rotate'),
              icon: IconType.RotateRight,
              run: actions.rotate,
            })}
            {edit({
              testId: 'adjust-image',
              label: t('item_list.adjust'),
              icon: IconType.Sliders,
              run: actions.adjust,
            })}
          </div>
        )}
      </div>
      {!isCover &&
        tool({
          testId: 'make-cover',
          label: t('item_list.make_cover'),
          icon: IconType.Star,
          run: actions.makeCover,
        })}
    </div>
  );
}

const TOOL_CLASSES =
  'w-11 h-11 flex items-center justify-center rounded-sm text-foreground hover:bg-muted disabled:opacity-40 transition-colors';

const EDIT_CLASSES =
  'min-h-11 flex items-center gap-3 rounded-sm px-3 text-left text-sm text-foreground hover:bg-muted disabled:opacity-40 transition-colors';
