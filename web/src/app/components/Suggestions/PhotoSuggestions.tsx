'use client';

import { useId, useRef, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { useKeptFocus } from '../Lookup/useKeptFocus';
import { useLookupPreference } from '../Lookup/useLookupPreference';
import { FormPhotoPicker } from './FormPhotoPicker';
import { PhotoStep, type PhotoStepProps } from './PhotoStep';
import { FormQuotaNote } from './QuotaNote';
import { NOTHING_REPLACED, withReplaced } from './replacedValues';
import { OnlyStoredPhoto, StoredPhotoPicker } from './StoredPhotoPicker';
import { chosenPhoto, loadStoredPhoto } from './storedPhotos';
import type { FormFields } from './suggestionChips';
import type {
  NewPhotoSource,
  PhotoSuggestionsProps,
  StoredPhotoSource,
} from './types';
import { useSteadyField } from './useSteadyField';
import { isBlocked, useSuggestionPermission } from './useSuggestionPermission';
import { useSuggestionPreference } from './useSuggestionPreference';
import { useSuggestionQuota } from './useSuggestionQuota';

/** For another photo: a request for the last one, now abandoned, may have counted. */
function countAfresh({
  checks,
  noteId,
}: Pick<PhotoStepProps, 'checks' | 'noteId'>) {
  // Without a note, suggestions from photos are off.
  if (noteId !== undefined) void checks.quota.refresh();
}

/** A new entry's photo, taken or chosen here first. */
function NewPhoto({
  source: { categoryName, photos, onPhotosChange },
  ...step
}: PhotoStepProps & { source: NewPhotoSource }) {
  const { t } = useI18n();
  const { uses, note } = step;
  const photo = photos.at(0);
  if (photo) {
    return (
      <PhotoStep
        {...step}
        categoryName={categoryName}
        photo={{ loadPhoto: () => Promise.resolve(photo) }}
        onRemovePhoto={() => onPhotosChange([])}
      />
    );
  }
  return (
    <>
      <FormPhotoPicker
        hint={
          uses.similar || uses.read
            ? t('suggestions.photo_hint')
            : t('suggestions.photo_only_hint')
        }
        onPick={(picked) => {
          onPhotosChange([picked]);
          countAfresh(step);
          // The owner may have changed their mind.
          if (step.noteId !== undefined) void step.checks.permission.check();
        }}
      />
      {note}
    </>
  );
}

/** The photos an entry has, one of them read from storage once its suggestions are asked for. */
function StoredPhotos({
  source: { categoryName, entryId, photos },
  chosenId,
  onChoose,
  ...step
}: PhotoStepProps & {
  source: StoredPhotoSource;
  chosenId: string | undefined;
  onChoose: (id: string) => void;
}) {
  const chosen = chosenPhoto(photos, chosenId);
  const { id, pathFull } = chosen;
  const isOnlyOne = photos.length === 1;
  return (
    <>
      {!isOnlyOne && (
        <StoredPhotoPicker
          photos={photos}
          chosenId={id}
          onChoose={(photoId) => {
            onChoose(photoId);
            countAfresh(step);
          }}
        />
      )}
      <PhotoStep
        key={id}
        {...step}
        categoryName={categoryName}
        photo={{ entryId, loadPhoto: () => loadStoredPhoto(pathFull) }}
        thumbnail={isOnlyOne && <OnlyStoredPhoto photo={chosen} />}
      />
    </>
  );
}

function Panel({
  similar,
  read,
  source,
  disabled,
  ...fields
}: PhotoSuggestionsProps & {
  /** Whether the lookup is on. */
  similar: boolean;
  /** Whether suggestions from photos are on. */
  read: boolean;
}) {
  const { t } = useI18n();
  const panel = useRef<HTMLFieldSetElement>(null);
  const quota = useSuggestionQuota(read);
  // Kept here, as whether a stored photo may be sent depends on who added it.
  const [chosenId, setChosenId] = useState(
    source.kind === 'stored' ? source.photos[0].id : undefined,
  );
  const photoId =
    source.kind === 'stored'
      ? chosenPhoto(source.photos, chosenId).id
      : undefined;
  const permission = useSuggestionPermission(
    { categoryId: fields.categoryId, photoId },
    read,
  );
  // The lookup goes on when the model may not be asked.
  const stopped =
    isBlocked(permission.permission) || quota.quota.kind === 'spent';
  const noteId = useId();
  // Kept here, so neither another photo nor another answer loses the way back.
  const [replaced, setReplaced] = useState(NOTHING_REPLACED);
  const fill = (filling: Partial<FormFields>) => {
    const { form, onFill } = fields;
    const filled = { ...form, ...filling };
    setReplaced(withReplaced(replaced, { form, filled }));
    onFill(filling);
  };
  const step = {
    ...fields,
    replaced,
    onFill: fill,
    uses: { similar, read: read && !stopped },
    checks: { quota, permission },
    noteId: read ? noteId : undefined,
    note: read && (
      <FormQuotaNote
        id={noteId}
        permission={permission.permission}
        quota={quota.quota}
        similar={similar}
      />
    ),
  };
  useSteadyField(panel);
  useKeptFocus(source.photos.length > 0 ? 'photo' : 'choosing', panel);
  return (
    <fieldset
      ref={panel}
      tabIndex={-1}
      disabled={disabled}
      data-testid="suggestions"
      aria-label={t('suggestions.group_label')}
      className="min-w-0 space-y-2 outline-none"
    >
      {source.kind === 'new' ? (
        <NewPhoto {...step} source={source} />
      ) : (
        <StoredPhotos
          {...step}
          source={source}
          chosenId={chosenId}
          onChoose={setChosenId}
        />
      )}
    </fieldset>
  );
}

/** Offers what can be read from an entry's photo, a new one's or a stored one's; nothing while suggestions and the lookup are both off, or a stored entry has no photo. */
export function PhotoSuggestions(props: PhotoSuggestionsProps) {
  const { source } = props;
  const { enabled: similar } = useLookupPreference();
  const { enabled: read } = useSuggestionPreference();
  if (!similar && !read) return null;
  if (source.kind === 'stored' && source.photos.length === 0) return null;
  return <Panel {...props} similar={similar} read={read} />;
}
