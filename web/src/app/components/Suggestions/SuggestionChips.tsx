'use client';

import { useId, type ReactNode } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { buttonClasses } from '../ui/buttonClasses';
import {
  countToTake,
  withAll,
  withText,
  type Chips,
  type FormFields,
} from './suggestionChips';

function Chip({
  testId,
  label,
  onUse,
  children,
}: {
  testId: string;
  /** What the chip fills. */
  label: string;
  onUse: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onUse}
      className="flex min-h-11 max-w-full items-center gap-2 rounded-sm bg-card px-3 py-1.5 text-left text-sm ring-1 ring-inset ring-control-border hover:bg-muted transition-colors"
    >
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      {children}
    </button>
  );
}

/** Several names in one box, since the title takes only one of them. */
function NameChoice({
  label,
  names,
  onUse,
}: {
  label: string;
  /** Best first. */
  names: string[];
  onUse: (name: string) => void;
}) {
  const labelId = useId();
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      data-testid="suggestion-names"
      className="w-full divide-y divide-control-border overflow-hidden rounded-sm border border-control-border bg-card"
    >
      <p id={labelId} className="px-3 py-1.5 text-xs text-muted-foreground">
        {label}
      </p>
      {names.map((name) => (
        <button
          key={name}
          type="button"
          data-testid="suggestion-title"
          onClick={() => onUse(name)}
          className="block min-h-11 w-full break-words px-3 py-1.5 text-left text-sm hover:bg-muted transition-colors focus-visible:-outline-offset-2"
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** What is on offer, each part filling the form only when pressed. */
export function SuggestionChips({
  chips,
  form,
  onFill,
}: {
  chips: Chips;
  form: FormFields;
  onFill: (fields: Partial<FormFields>) => void;
}) {
  const { t } = useI18n();
  const { titles, otherTitles } = chips;
  const takeTitle = (title: string) => onFill({ title });
  return (
    <div className="flex flex-wrap gap-2">
      {countToTake(chips) > 1 && (
        <button
          type="button"
          data-testid="suggestions-use-all"
          onClick={() => onFill(withAll(form, chips))}
          className={buttonClasses('w-full')}
        >
          {t('suggestions.use_all')}
        </button>
      )}
      {titles.length === 1 && (
        <Chip
          testId="suggestion-title"
          label={t('item_create.title')}
          onUse={() => takeTitle(titles[0])}
        >
          <span className="min-w-0 break-words">{titles[0]}</span>
        </Chip>
      )}
      {titles.length > 1 && (
        <NameChoice
          label={t('suggestions.choose_title')}
          names={titles}
          onUse={takeTitle}
        />
      )}
      {otherTitles.length > 0 && (
        <NameChoice
          label={t('suggestions.swap_title')}
          names={otherTitles}
          onUse={takeTitle}
        />
      )}
      {chips.places.map((place) => (
        <Chip
          key={place}
          testId="suggestion-place"
          label={t('item_create.place')}
          onUse={() => onFill({ place })}
        >
          <span className="min-w-0 break-words">{place}</span>
        </Chip>
      ))}
      {chips.tags.map(({ tag, isNew }) => (
        <Chip
          key={tag}
          testId="suggestion-tag"
          label={t('suggestions.tag')}
          onUse={() => onFill({ tags: [...form.tags, tag] })}
        >
          <span className="min-w-0 break-words">{tag}</span>
          {isNew && (
            <span data-testid="suggestion-new" className="tag-chip shrink-0">
              {t('suggestions.new_tag')}
            </span>
          )}
        </Chip>
      ))}
      {chips.texts.map((text) => (
        <Chip
          key={text}
          testId="suggestion-text"
          label={t('suggestions.text')}
          onUse={() =>
            onFill({ description: withText(form.description, text) })
          }
        >
          <span className="min-w-0">
            {t('suggestions.add_text')}
            <span className="line-clamp-2 break-words text-xs text-muted-foreground">
              {text}
            </span>
          </span>
        </Chip>
      ))}
    </div>
  );
}
