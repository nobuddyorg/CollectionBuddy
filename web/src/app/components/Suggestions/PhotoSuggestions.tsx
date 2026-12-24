'use client';

import { useRef } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { useKeptFocus } from '../Lookup/useKeptFocus';
import { useLookupPreference } from '../Lookup/useLookupPreference';
import { FormPhotoPicker } from './FormPhotoPicker';
import { PhotoStep } from './PhotoStep';
import type { PhotoSuggestionsProps } from './types';
import { useSuggestionPreference } from './useSuggestionPreference';
import type { SuggestionRequest } from './useSuggestions';

function Panel({
  uses,
  ...props
}: PhotoSuggestionsProps & { uses: SuggestionRequest['uses'] }) {
  const { t } = useI18n();
  const { newEntry, disabled } = props;
  const photo = newEntry.photos.at(0);
  const panel = useRef<HTMLFieldSetElement>(null);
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
        <PhotoStep {...props} photo={photo} uses={uses} />
      ) : (
        <FormPhotoPicker
          onPick={(picked) => newEntry.onPhotosChange([picked])}
        />
      )}
    </fieldset>
  );
}

/** Offers a new entry a photo and what can be read from it; nothing while suggestions and the lookup are both off. */
export function PhotoSuggestions(props: PhotoSuggestionsProps) {
  const { enabled: similar } = useLookupPreference();
  const { enabled: read } = useSuggestionPreference();
  if (!similar && !read) return null;
  return <Panel {...props} uses={{ similar, read }} />;
}
