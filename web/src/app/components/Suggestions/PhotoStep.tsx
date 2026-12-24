'use client';

import { useRef } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { useKeptFocus } from '../Lookup/useKeptFocus';
import { buttonClasses } from '../ui/buttonClasses';
import { Spinner } from '../ui/Spinner';
import { SuggestionChips } from './SuggestionChips';
import { anyWorking, SuggestionStatus } from './SuggestionStatus';
import { chipCount, chipsLeft, mergeSuggestions } from './suggestionChips';
import type { PhotoSuggestionsProps } from './types';
import {
  useSuggestions,
  type SourceState,
  type SuggestionRequest,
} from './useSuggestions';

const suggestionsOf = (source: SourceState) =>
  source.kind === 'answered' ? [source.suggestion] : [];

/** With a photo there: Suggest, what came of it, and the way to another photo, which unmounts this and so abandons what runs. */
export function PhotoStep({
  photo,
  uses,
  categoryId,
  newEntry: { categoryName, onPhotosChange },
  knownTags,
  form,
  onFill,
}: Omit<PhotoSuggestionsProps, 'disabled'> & {
  photo: File;
  uses: SuggestionRequest['uses'];
}) {
  const { t, language } = useI18n();
  const { sources, suggest } = useSuggestions();
  const working = anyWorking(sources);
  const offered = mergeSuggestions({
    similar: suggestionsOf(sources.similar),
    read: suggestionsOf(sources.read),
    collection: categoryName,
    knownTags,
  });
  const chips = chipsLeft(offered, form);
  const left = chipCount(chips);
  const step = useRef<HTMLDivElement>(null);
  // A used chip disappears, and the focus it had with it.
  useKeptFocus(String(left), step);

  const askOnce = () => {
    if (working) return;
    suggest({
      photo,
      categoryId,
      collection: categoryName,
      tags: knownTags,
      language,
      uses,
    });
  };

  return (
    <div ref={step} tabIndex={-1} className="space-y-3 outline-none">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-testid="suggestions-suggest"
          // Not `disabled`, which would drop the focus of whoever just pressed it.
          aria-disabled={working}
          onClick={askOnce}
          className={buttonClasses(
            'flex flex-1 items-center justify-center gap-2 aria-disabled:opacity-50',
          )}
        >
          {working && <Spinner size="sm" />}
          {t('suggestions.suggest')}
        </button>
        <button
          type="button"
          data-testid="suggestions-remove-photo"
          onClick={() => onPhotosChange([])}
          className={buttonClasses('flex-1')}
        >
          {t('suggestions.remove_photo')}
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        {uses.read ? t('suggestions.sends') : t('suggestions.compares')}
      </p>
      <SuggestionStatus
        sources={sources}
        offered={chipCount(offered)}
        left={left}
      />
      {left > 0 && (
        <SuggestionChips chips={chips} form={form} onFill={onFill} />
      )}
    </div>
  );
}
