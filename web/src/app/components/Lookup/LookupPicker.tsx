'use client';

import { useI18n } from '../../i18n/useI18n';
import { useCameraCapture } from '../../lib/useCameraCapture';
import Icon, { IconType } from '../Icon';
import { buttonClasses, filledButtonClasses } from '../ui/buttonClasses';

/** A file input's label, which is what is seen and pressed. */
export const PHOTO_LABEL_CLASSES =
  'flex flex-1 cursor-pointer items-center justify-center gap-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground';

/** Hands on the one photo picked; `camera` opens the camera instead of the files. */
export function PhotoInput({
  onPick,
  camera,
  testId,
}: {
  onPick: (photo: File) => void;
  camera: boolean;
  testId: string;
}) {
  return (
    <input
      type="file"
      accept="image/*"
      capture={camera ? 'environment' : undefined}
      data-testid={testId}
      className="sr-only"
      onChange={(event) => {
        const photo = event.target.files?.[0];
        // Emptied, or picking the same photo again would fire no change at all.
        event.target.value = '';
        if (photo) onPick(photo);
      }}
    />
  );
}

/** Take photo on a touch screen, where `capture` opens the camera; Choose photo everywhere. */
export function LookupPicker({ onPick }: { onPick: (photo: File) => void }) {
  const { t } = useI18n();
  const hasCamera = useCameraCapture();
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      {hasCamera && (
        <label className={filledButtonClasses('primary', PHOTO_LABEL_CLASSES)}>
          <PhotoInput onPick={onPick} camera testId="lookup-take-photo" />
          <Icon icon={IconType.Camera} className="h-4 w-4" aria-hidden="true" />
          {t('lookup.take_photo')}
        </label>
      )}
      <label
        className={
          hasCamera
            ? buttonClasses(PHOTO_LABEL_CLASSES)
            : filledButtonClasses('primary', PHOTO_LABEL_CLASSES)
        }
      >
        <PhotoInput
          onPick={onPick}
          camera={false}
          testId="lookup-choose-photo"
        />
        <Icon icon={IconType.Photo} className="h-4 w-4" aria-hidden="true" />
        {t('lookup.choose_photo')}
      </label>
    </div>
  );
}
