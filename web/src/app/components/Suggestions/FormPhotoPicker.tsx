'use client';

import { useI18n } from '../../i18n/useI18n';
import { useCameraCapture } from '../../lib/useCameraCapture';
import Icon, { IconType } from '../Icon';
import { PHOTO_LABEL_CLASSES, PhotoInput } from '../Lookup/LookupPicker';
import { buttonClasses } from '../ui/buttonClasses';

/** The lookup's two ways to a photo, both quiet: the form's one filled button is the one that saves. */
export function FormPhotoPicker({ onPick }: { onPick: (photo: File) => void }) {
  const { t } = useI18n();
  const hasCamera = useCameraCapture();
  return (
    <>
      <p className="text-xs text-muted-foreground">
        {t('suggestions.photo_hint')}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        {hasCamera && (
          <label className={buttonClasses(PHOTO_LABEL_CLASSES)}>
            <PhotoInput
              onPick={onPick}
              camera
              testId="suggestions-take-photo"
            />
            <Icon
              icon={IconType.Camera}
              className="h-4 w-4"
              aria-hidden="true"
            />
            {t('lookup.take_photo')}
          </label>
        )}
        <label className={buttonClasses(PHOTO_LABEL_CLASSES)}>
          <PhotoInput
            onPick={onPick}
            camera={false}
            testId="suggestions-choose-photo"
          />
          <Icon icon={IconType.Photo} className="h-4 w-4" aria-hidden="true" />
          {t('lookup.choose_photo')}
        </label>
      </div>
    </>
  );
}
