'use client';

import { useId, useRef } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { useKeptFocus } from '../Lookup/useKeptFocus';
import { useLookupPreference } from '../Lookup/useLookupPreference';
import { FormPhotoPicker } from './FormPhotoPicker';
import { PhotoStep } from './PhotoStep';
import { FormQuotaNote } from './QuotaNote';
import type { PhotoSuggestionsProps } from './types';
import { useSteadyField } from './useSteadyField';
import { useSuggestionPreference } from './useSuggestionPreference';
import { useSuggestionQuota } from './useSuggestionQuota';

function Panel({
  similar,
  read,
  ...props
}: PhotoSuggestionsProps & {
  /** Whether the lookup is on. */
  similar: boolean;
  /** Whether suggestions from photos are on. */
  read: boolean;
}) {
  const { t } = useI18n();
  const { newEntry, disabled } = props;
  const photo = newEntry.photos.at(0);
  const panel = useRef<HTMLFieldSetElement>(null);
  const control = useSuggestionQuota(read);
  // The lookup goes on when the model's day is over.
  const uses = { similar, read: read && control.quota.kind !== 'spent' };
  const noteId = useId();
  const note = read && (
    <FormQuotaNote id={noteId} quota={control.quota} similar={similar} />
  );
  useSteadyField(panel);
  useKeptFocus(photo ? 'photo' : 'choosing', panel);
  return (
    <fieldset
      ref={panel}
      tabIndex={-1}
      disabled={disabled}
      data-testid="suggestions"
      aria-label={t('suggestions.group_label')}
      className="min-w-0 space-y-3 outline-none"
    >
      {photo ? (
        <PhotoStep
          {...props}
          photo={photo}
          uses={uses}
          quota={control}
          noteId={read ? noteId : undefined}
          note={note}
        />
      ) : (
        <>
          <FormPhotoPicker
            hint={
              uses.similar || uses.read
                ? t('suggestions.photo_hint')
                : t('suggestions.photo_only_hint')
            }
            onPick={(picked) => {
              newEntry.onPhotosChange([picked]);
              // A request the last photo's removal abandoned may have counted.
              if (read) void control.refresh();
            }}
          />
          {note}
        </>
      )}
    </fieldset>
  );
}

/** Offers a new entry a photo and what can be read from it; nothing while suggestions and the lookup are both off. */
export function PhotoSuggestions(props: PhotoSuggestionsProps) {
  const { enabled: similar } = useLookupPreference();
  const { enabled: read } = useSuggestionPreference();
  if (!similar && !read) return null;
  return <Panel {...props} similar={similar} read={read} />;
}
