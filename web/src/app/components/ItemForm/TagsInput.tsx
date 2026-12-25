'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';
import { MAX_TAG_LENGTH, MAX_TAGS } from '../../lib/textLimits';
import { matchingTags, storedSpelling, withTypedTag } from './tagMatches';
import { tagOptionId, TagSuggestions } from './TagSuggestions';

// Matches .tag-flash's animation-duration in globals.css; a timer, not onAnimationEnd, so it always clears.
const FLASH_DURATION_MS = 350;

export function TagsInput({
  id,
  tags,
  setTags,
  onTypedTagChange,
  knownTags,
}: {
  id?: string;
  tags: string[];
  setTags: (tags: string[]) => void;
  /** Reports what is typed but not a tag yet, or '', as the tag it would become. */
  onTypedTagChange: (tag: string) => void;
  /** The collection's tags to offer while typing, most used first. */
  knownTags: string[];
}) {
  const { t, tCount } = useI18n();
  const [tagInput, setTagInput] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listId = useId();
  // Typed again, these keep the new spelling, or a tag's case could never be corrected.
  const removedTags = useRef<string[]>([]);
  // Flashes the chip already covering a repeated tag, or the field clearing looks like nothing happened.
  const [flashedTag, setFlashedTag] = useState<string | null>(null);

  useEffect(() => {
    if (!flashedTag) return;
    const timer = setTimeout(() => setFlashedTag(null), FLASH_DURATION_MS);
    return () => clearTimeout(timer);
  }, [flashedTag]);

  // Read-only rather than disabled at the limit, so Backspace still removes the last tag.
  const atLimit = tags.length >= MAX_TAGS;

  const matches = listOpen
    ? matchingTags({ typed: tagInput, known: knownTags, taken: tags })
    : [];
  const showMatches = matches.length > 0;
  const highlighted: string | undefined = matches[activeIndex];

  const closeList = () => {
    setListOpen(false);
    setActiveIndex(-1);
  };

  /** The tag a typed text stands for, in the collection's own spelling. */
  const asTag = (typed: string) => {
    const kept = knownTags.filter((tag) => !removedTags.current.includes(tag));
    return storedSpelling(typed.trim().slice(0, MAX_TAG_LENGTH), kept);
  };

  const showTyped = (typed: string) => {
    // Not the field's maxLength, which would cut a pasted list of tags short.
    setTagInput(typed.slice(0, MAX_TAG_LENGTH));
    onTypedTagChange(asTag(typed));
  };

  /** Adds what is new of `values`; `rest` stays in the field. */
  const addTags = (values: string[], rest = '') => {
    showTyped(rest);
    closeList();
    const added = values.reduce(withTypedTag, tags);
    if (added !== tags) setTags(added);
    else setFlashedTag(values.find((value) => tags.includes(value)) ?? null);
  };

  const change = (typed: string) => {
    const parts = typed.split(',');
    const rest = parts.pop()!;
    // Seen here, not as a key: a phone's keyboard reports a comma as no key at all.
    if (parts.length > 0) {
      addTags(parts.map(asTag), rest.trimStart());
      return;
    }
    showTyped(typed);
    setListOpen(true);
    setActiveIndex(-1);
  };

  const removeTag = useCallback(
    (value: string) => {
      removedTags.current.push(value);
      setTags(tags.filter((tag) => tag !== value));
    },
    [tags, setTags],
  );

  const emptyPlaceholder =
    tags.length === 0 ? t('item_create.tags_placeholder') : '';

  const onKeyDownInList = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % matches.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? matches.length : index) - 1);
    } else if (event.key === 'Escape') {
      // Left to bubble, the keystroke reaches the modal's Escape listener and closes the whole form.
      event.preventDefault();
      event.stopPropagation();
      closeList();
    } else if (event.key === 'Tab') {
      // Here, not on blur: Chromium makes the scrolling list a tab stop, so it must be gone before focus moves.
      closeList();
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (showMatches) onKeyDownInList(event);
    if (event.key === 'Enter' || (event.key === ',' && highlighted)) {
      event.preventDefault();
      addTags([highlighted ?? asTag(tagInput)]);
    } else if (event.key === 'Backspace' && !tagInput && tags.length > 0) {
      removeTag(tags[tags.length - 1]);
    }
  };

  return (
    <div className="relative">
      <div className="rounded-sm bg-card text-card-foreground px-3 py-1.5 min-h-11 flex flex-wrap items-center gap-2 ring-1 ring-inset ring-control-border has-[input:focus]:ring-foreground has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-foreground">
        {tags.map((tag) => (
          <span
            key={tag}
            data-testid="tag-chip"
            className={`fade-up tag-chip flex items-center ${tag === flashedTag ? 'tag-flash' : ''}`}
          >
            {tag}
            <button
              type="button"
              data-testid="remove-tag"
              onClick={() => removeTag(tag)}
              // Taller than the chip, whose padding it reaches into, so neither grows for the finger.
              className="-my-2 -mr-2 h-8 w-8 flex items-center justify-center rounded-sm text-foreground/60 hover:text-destructive"
              aria-label={t('item_create.remove_tag', { tag })}
              title={t('item_create.remove_tag', { tag })}
            >
              <Icon
                icon={IconType.Close}
                className="w-3.5 h-3.5"
                // Trailing override: Close's own default is a thinner 2.
                strokeWidth="3"
              />
            </button>
          </span>
        ))}
        <input
          id={id}
          data-testid="item-tags"
          value={tagInput}
          readOnly={atLimit}
          role="combobox"
          aria-expanded={showMatches}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            highlighted ? tagOptionId(listId, activeIndex) : undefined
          }
          autoComplete="off"
          onChange={(event) => change(event.target.value)}
          onFocus={() => setListOpen(true)}
          onBlur={closeList}
          onKeyDown={onKeyDown}
          placeholder={
            atLimit
              ? t('item_create.tags_limit', { max: MAX_TAGS })
              : emptyPlaceholder
          }
          enterKeyHint="done"
          // The box around it wears the focus ring, as every other field's own box does.
          className="-my-1 min-w-[100px] flex-1 bg-transparent py-1 outline-none placeholder:text-muted-foreground"
        />
        <span role="status" className="sr-only">
          {showMatches
            ? tCount('item_list.results_count', { count: matches.length })
            : tCount('item_create.tags_count', { count: tags.length })}
        </span>
      </div>
      {showMatches && (
        <TagSuggestions
          listId={listId}
          matches={matches}
          activeIndex={activeIndex}
          onChoose={(tag) => addTags([tag])}
        />
      )}
    </div>
  );
}
