'use client';

import { useId } from 'react';

import { useI18n } from '../../i18n/useI18n';
import {
  photoBackdropClass,
  usePhotoBackdrop,
} from '../../lib/usePhotoBackdrop';
import Icon, { IconType } from '../Icon';
import type { StoredPhoto } from './types';

/** The photo, or its place in the row until its URL is signed; its label names it. */
function Thumbnail({
  photo,
  position,
}: {
  photo: StoredPhoto;
  position?: number;
}) {
  const { backdrop } = usePhotoBackdrop();
  const url = photo.urlThumb ?? photo.urlFull;
  return (
    <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-muted text-sm text-foreground ring-1 ring-inset ring-control-border">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- the static export is unoptimized, so next/image is <img> plus runtime
        <img
          src={url}
          alt=""
          // As on the card, so the browser takes the copy it already has.
          crossOrigin="anonymous"
          className={`h-full w-full object-contain ${photoBackdropClass(backdrop)}`}
        />
      ) : (
        position
      )}
    </span>
  );
}

/** The entry's one photo, which is the one read for suggestions. */
export function OnlyStoredPhoto({ photo }: { photo: StoredPhoto }) {
  const { t } = useI18n();
  return (
    <span
      role="img"
      aria-label={t('suggestions.stored_photo')}
      data-testid="suggestions-stored-photo"
    >
      <Thumbnail photo={photo} />
    </span>
  );
}

/** Which of an entry's several photos is read for suggestions. */
export function StoredPhotoPicker({
  photos,
  chosenId,
  onChoose,
}: {
  photos: StoredPhoto[];
  chosenId: string;
  onChoose: (id: string) => void;
}) {
  const { t } = useI18n();
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="text-xs text-muted-foreground">
        {t('suggestions.choose_stored_photo')}
      </legend>
      <div className="-mx-1 flex gap-2 overflow-x-auto p-1">
        {photos.map((photo, index) => (
          <label key={photo.id} className="relative shrink-0 cursor-pointer">
            <input
              type="radio"
              name={name}
              data-testid="suggestions-photo-choice"
              aria-label={t('suggestions.photo_position', {
                position: index + 1,
                count: photos.length,
              })}
              checked={photo.id === chosenId}
              onChange={() => onChoose(photo.id)}
              className="peer sr-only"
            />
            <span className="block rounded-sm outline-offset-1 outline-primary peer-checked:outline-2 peer-focus-visible:outline-4">
              <Thumbnail photo={photo} position={index + 1} />
            </span>
            <span
              aria-hidden="true"
              className="absolute right-0.5 bottom-0.5 hidden rounded-full bg-primary p-0.5 text-primary-foreground peer-checked:block"
            >
              <Icon icon={IconType.Check} className="h-3.5 w-3.5" />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
