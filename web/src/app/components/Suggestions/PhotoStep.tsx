'use client';

import { useRef, useState, type ReactNode } from 'react';

import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';
import { EMPTY_ITEM_FORM_VALUES } from '../ItemForm/types';
import { useKeptFocus } from '../Lookup/useKeptFocus';
import { buttonClasses } from '../ui/buttonClasses';
import { Spinner } from '../ui/Spinner';
import { SuggestionChips } from './SuggestionChips';
import { anyWorking, SuggestionStatus } from './SuggestionStatus';
import {
  chipsLeft,
  matchesOf,
  mergeSuggestions,
  progressOf,
  withTaken,
  type FormFields,
} from './suggestionChips';
import type { ReplacedValues } from './replacedValues';
import type { PhotoSuggestionsProps } from './types';
import {
  useSuggestions,
  type Checks,
  type SourceState,
  type SuggestionRequest,
} from './useSuggestions';

const suggestionsOf = (source: SourceState) =>
  source.kind === 'answered' ? [source.suggestion] : [];

/** What a photo step needs whatever photo it is about. */
export type PhotoStepProps = Omit<
  PhotoSuggestionsProps,
  'disabled' | 'source'
> & {
  /** What the button does right now: not the model while it may not be asked. */
  uses: SuggestionRequest['uses'];
  checks: Checks;
  noteId: string | undefined;
  /** What is left today, beside the button it is about. */
  note: ReactNode;
  /** What taps replaced so far, to be offered back. */
  replaced: ReplacedValues;
};

/** With a photo there: the button that asks and what came of it; another photo unmounts this and so abandons what runs. */
export function PhotoStep({
  photo,
  onRemovePhoto,
  categoryName,
  uses,
  checks,
  noteId,
  note,
  replaced,
  thumbnail,
  categoryId,
  knownTags,
  form,
  onFill,
}: PhotoStepProps & {
  photo: Pick<SuggestionRequest, 'loadPhoto' | 'entryId'>;
  /** Only for a photo not stored yet. */
  onRemovePhoto?: () => void;
  /** The collection's name. */
  categoryName: string;
  /** The photo itself, unless it is shown above. */
  thumbnail?: ReactNode;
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
  const chips = chipsLeft(offered, { form, taken, replaced });
  const progress = progressOf({ offered, chips, taken });
  // The note is there and the model is not asked: it then says what the button still does.
  const stopped = noteId !== undefined && !uses.read;
  const blocked = working || !(uses.similar || uses.read);
  const step = useRef<HTMLDivElement>(null);
  // A used chip disappears, and the focus it had with it.
  useKeptFocus(JSON.stringify(chips), step);

  const askOnce = () => {
    if (blocked) return;
    setTaken(EMPTY_ITEM_FORM_VALUES);
    suggest({
      ...photo,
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
    <div ref={step} tabIndex={-1} className="flex flex-col gap-2 outline-none">
      <div
        className={`items-center gap-x-3 gap-y-1 ${thumbnail ? 'grid grid-cols-[auto_minmax(0,1fr)]' : 'flex flex-wrap'}`}
      >
        {thumbnail && (
          <div className={note && !stopped ? 'row-span-2' : ''}>
            {thumbnail}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="suggestions-suggest"
            // Not `disabled`, which would drop the focus of whoever just pressed it.
            aria-disabled={blocked}
            aria-describedby={noteId}
            onClick={askOnce}
            className={buttonClasses(
              'flex items-center gap-2 whitespace-nowrap',
            )}
          >
            {working && <Spinner size="sm" />}
            {uses.read && !working && (
              <Icon
                icon={IconType.Sparkles}
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              />
            )}
            {uses.read ? t('suggestions.ask_ai') : t('suggestions.suggest')}
          </button>
          {onRemovePhoto && (
            <button
              type="button"
              data-testid="suggestions-remove-photo"
              onClick={onRemovePhoto}
              className={buttonClasses()}
            >
              {t('suggestions.remove_photo')}
            </button>
          )}
        </div>
        {note && (
          // Why nothing is sent takes the whole width; what is left fits beside or under the button.
          <div
            className={
              stopped ? 'col-span-full mt-1 basis-full' : 'min-w-36 flex-1'
            }
          >
            {note}
          </div>
        )}
      </div>
      {(uses.read || (uses.similar && !stopped)) && (
        <p className="text-xs text-muted-foreground">
          {uses.read ? t('suggestions.sends') : t('suggestions.compares')}
        </p>
      )}
      <SuggestionStatus
        sources={sources}
        progress={progress}
        matches={matchesOf({ offered, chips, form, taken })}
      />
      <SuggestionChips chips={chips} form={form} onFill={take} />
    </div>
  );
}
