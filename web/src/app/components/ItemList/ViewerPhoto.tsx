import { cssFilterOf } from '../../lib/photoAdjustment';
import type { Dimensions } from '../../lib/photoDimensions';
import { fitFor, previewLayout, totalDegrees } from '../../lib/rotation';
import { usePhotoSource, type ShownPhoto } from './shownPhoto';
import type { AdjustDraft } from './useAdjustDraft';
import type { RotationDraft } from './useRotationDraft';

/** The photo the viewer last finished loading, at its stored size. */
export type Shown = { path: string; width: number; height: number };

type Editing = Extract<RotationDraft, { kind: 'editing' }>;

/** A preview's frame at `size`'s proportions, fitted by container units, never enlarged. */
function fittedFrame(size: Dimensions) {
  return {
    width: `min(100cqw, ${(100 * size.width) / size.height}cqh, ${size.width}px)`,
    aspectRatio: `${size.width} / ${size.height}`,
  };
}

/** The live preview's frame and photo: stored proportions, fitted by container units, never enlarged. */
function previewStyles(draft: Editing, shown: Shown) {
  const transparent =
    draft.inspection.kind === 'ready' &&
    draft.inspection.inspection.transparent;
  // Shown whole until the photo is read: only then is it known to be a cut-out or to crop.
  const fit = draft.inspection.kind === 'ready' ? fitFor(transparent) : 'whole';
  const degrees = totalDegrees(draft.rotation);
  const { frame, photoShare } = previewLayout({ photo: shown, degrees, fit });
  return {
    transparent,
    frame: fittedFrame(frame),
    photo: {
      width: `${100 * photoShare.width}%`,
      height: `${100 * photoShare.height}%`,
      transform: `translate(-50%, -50%) rotate(${degrees}deg)`,
    },
  };
}

/** The shown photo, or its rotation's live preview: the stored result's frame, the photo turned inside it. */
export function ViewerPhoto({
  photo: shownPhoto,
  alt,
  draft,
  adjust,
  shown,
  backdropClass,
  onLoad,
  onClick,
}: {
  photo: ShownPhoto;
  alt: string;
  draft: RotationDraft;
  /** An open adjustment previews as a CSS filter on the photo. */
  adjust: AdjustDraft;
  shown: Shown;
  /** The chosen backdrop behind a cut-out's see-through background; not behind a failed photo's alt text. */
  backdropClass: string;
  onLoad: (photo: HTMLImageElement) => void;
  onClick: () => void;
}) {
  const loaded = shown.path === shownPhoto.key;
  const source = usePhotoSource(shownPhoto);
  const preview =
    draft.kind === 'editing' && loaded
      ? previewStyles(draft, shown)
      : undefined;
  const adjusting = adjust.kind === 'adjusting' && loaded;
  const fitted = `w-auto h-auto max-w-full max-h-full object-contain rounded-sm shadow-lg ${loaded ? backdropClass : ''}`;
  const photo = (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the static export is unoptimized, and tap-to-close is pointer-only: the Close button and Escape cover the keyboard
    <img
      data-testid="viewer-photo"
      {...source}
      alt={alt}
      decoding="async"
      // Same reasoning as the grid: see the note in ImageGrid.tsx.
      crossOrigin="anonymous"
      onLoad={(event) => onLoad(event.currentTarget)}
      style={
        adjust.kind === 'adjusting' && loaded
          ? { filter: cssFilterOf(adjust.adjustment) }
          : preview?.photo
      }
      className={photoClass({ preview: Boolean(preview), adjusting, fitted })}
      onClick={onClick}
    />
  );
  if (adjusting) {
    return (
      // The filter on the photo alone: on a backdrop it would recolour the backdrop too.
      <div
        data-testid="adjust-preview"
        style={fittedFrame(shown)}
        className={`overflow-hidden rounded-sm shadow-lg ${backdropClass}`}
      >
        {photo}
      </div>
    );
  }
  if (!preview) return photo;
  return (
    <div
      data-testid="rotation-preview"
      style={preview.frame}
      // A cut-out's corners stay see-through, so the chosen backdrop shows there too.
      className={`relative overflow-hidden rounded-sm shadow-lg ${
        preview.transparent ? backdropClass : ''
      }`}
    >
      {photo}
    </div>
  );
}

function photoClass({
  preview,
  adjusting,
  fitted,
}: {
  preview: boolean;
  adjusting: boolean;
  fitted: string;
}): string {
  if (adjusting) return 'block h-full w-full';
  return preview ? 'absolute left-1/2 top-1/2 max-w-none' : fitted;
}
