'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';
import { MAX_TAG_LENGTH, MAX_TAGS } from '../../lib/textLimits';
import { matchingTags, storedSpelling } from './tagMatches';
import { tagOptionId, TagSuggestions } from './TagSuggestions';

// Matches .tag-flash's animation-duration in globals.css; a timer, not onAnimationEnd, so it always clears.
const FLASH_DURATION_MS = 350;

export function TagsInput({
  id,
  tags,
  setTags,
  knownTags,
}: {
  id?: string;
  tags: string[];
  setTags: (tags: string[]) => void;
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

  const addTag = (value: string) => {
    setTagInput('');
    closeList();
    if (tags.includes(value)) {
      setFlashedTag(value);
      return;
    }
    // Typed before the last free place was filled some other way.
    if (atLimit) return;
    setTags([...tags, value]);
  };

  const addTyped = () => {
    const typed = tagInput.trim();
    if (!typed) return;
    const kept = knownTags.filter((tag) => !removedTags.current.includes(tag));
    addTag(storedSpelling(typed, kept));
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
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      if (highlighted) addTag(highlighted);
      else addTyped();
    } else if (event.key === 'Backspace' && !tagInput && tags.length > 0) {
      removeTag(tags[tags.length - 1]);
    }
  };

  return (
    <div className="relative">
      <div className="rounded-sm bg-card text-card-foreground px-2 py-1.5 min-h-11 flex flex-wrap items-center gap-1.5 ring-1 ring-inset ring-control-border focus-within:ring-foreground">
        {tags.map((tag) => (
          <span
            key={tag}
            data-testid="tag-chip"
            className={`fade-up tag-chip flex items-center gap-1.5 ${tag === flashedTag ? 'tag-flash' : ''}`}
          >
            {tag}
            <button
              type="button"
              data-testid="remove-tag"
              onClick={() => removeTag(tag)}
              className="relative w-3.5 h-3.5 flex items-center justify-center rounded-full text-foreground/50 hover:text-destructive after:absolute after:-inset-2 after:content-['']"
              aria-label={t('item_create.remove_tag', { tag })}
              title={t('item_create.remove_tag', { tag })}
            >
              <Icon
                icon={IconType.Close}
                className="w-3 h-3"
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
          maxLength={MAX_TAG_LENGTH}
          readOnly={atLimit}
          role="combobox"
          aria-expanded={showMatches}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            highlighted ? tagOptionId(listId, activeIndex) : undefined
          }
          autoComplete="off"
          onChange={(event) => {
            setTagInput(event.target.value);
            setListOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setListOpen(true)}
          onBlur={closeList}
          onKeyDown={onKeyDown}
          placeholder={
            atLimit
              ? t('item_create.tags_limit', { max: MAX_TAGS })
              : emptyPlaceholder
          }
          enterKeyHint="done"
          className="flex-1 min-w-[100px] bg-transparent py-1 text-sm"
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
          onChoose={addTag}
        />
      )}
    </div>
  );
}
