'use client';

import { useRef, useState, type ReactNode } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { EMPTY_ITEM_FORM_VALUES } from '../ItemForm/types';
import { useKeptFocus } from '../Lookup/useKeptFocus';
import { buttonClasses } from '../ui/buttonClasses';
import { Spinner } from '../ui/Spinner';
import { SuggestionChips } from './SuggestionChips';
import { anyWorking, SuggestionStatus } from './SuggestionStatus';
import {
  chipsLeft,
  countToTake,
  mergeSuggestions,
  withTaken,
  type FormFields,
} from './suggestionChips';
import type { PhotoSuggestionsProps } from './types';
import {
  useSuggestions,
  type Checks,
  type SourceState,
  type SuggestionRequest,
} from './useSuggestions';

const suggestionsOf = (source: SourceState) =>
  source.kind === 'answered' ? [source.suggestion] : [];

/** With a photo there: Suggest, what came of it, and the way to another photo, which unmounts this and so abandons what runs. */
export function PhotoStep({
  photo,
  uses,
  checks,
  noteId,
  note,
  categoryId,
  newEntry: { categoryName, onPhotosChange },
  knownTags,
  form,
  onFill,
}: Omit<PhotoSuggestionsProps, 'disabled'> & {
  photo: File;
  /** What Suggest does right now: not the model while it may not be asked. */
  uses: SuggestionRequest['uses'];
  checks: Checks;
  noteId: string | undefined;
  /** What is left today, beside the button it is about. */
  note: ReactNode;
}) {
  const { t, language } = useI18n();
  const { sources, suggest } = useSuggestions(checks);
  // What the form took from the current answers, so correcting it there does not offer it again.
  const [taken, setTaken] = useState<FormFields>(EMPTY_ITEM_FORM_VALUES);
  const working = anyWorking(sources);
  const offered = mergeSuggestions({
    similar: suggestionsOf(sources.similar),
    read: suggestionsOf(sources.read),
    collection: categoryName,
    knownTags,
  });
  const chips = chipsLeft(chipsLeft(offered, form), taken);
  const left = countToTake(chips);
  // The note is there and the model is not asked: it then says what Suggest still does.
  const stopped = noteId !== undefined && !uses.read;
  const blocked = working || !(uses.similar || uses.read);
  const step = useRef<HTMLDivElement>(null);
  // A used chip disappears, and the focus it had with it.
  useKeptFocus(JSON.stringify(chips), step);

  const askOnce = () => {
    if (blocked) return;
    setTaken(EMPTY_ITEM_FORM_VALUES);
    suggest({
      photo,
      categoryId,
      collection: categoryName,
      tags: knownTags,
      language,
      uses,
    });
  };

  const take = (fields: Partial<FormFields>) => {
    setTaken(withTaken(taken, { chips, filled: { ...form, ...fields } }));
    onFill(fields);
  };

  return (
    <div ref={step} tabIndex={-1} className="space-y-3 outline-none">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-testid="suggestions-suggest"
          // Not `disabled`, which would drop the focus of whoever just pressed it.
          aria-disabled={blocked}
          aria-describedby={noteId}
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
      {note}
      {(uses.read || (uses.similar && !stopped)) && (
        <p className="text-xs text-muted-foreground">
          {uses.read ? t('suggestions.sends') : t('suggestions.compares')}
        </p>
      )}
      <SuggestionStatus
        sources={sources}
        offered={countToTake(offered)}
        left={left}
      />
      {(left > 0 || chips.otherTitles.length > 0) && (
        <SuggestionChips chips={chips} form={form} onFill={take} />
      )}
    </div>
  );
}
