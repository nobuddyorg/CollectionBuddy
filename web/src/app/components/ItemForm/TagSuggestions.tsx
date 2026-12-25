'use client';

import { useEffect, useRef } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { useListPlacement } from './useListPlacement';

export const tagOptionId = (listId: string, index: number) =>
  `${listId}-opt-${index}`;

/** The tag field's listbox, in PlaceAutocomplete's looks; its parent element is what it hangs below or above. */
export function TagSuggestions({
  listId,
  matches,
  activeIndex,
  onChoose,
}: {
  listId: string;
  matches: string[];
  activeIndex: number;
  onChoose: (tag: string) => void;
}) {
  const { t } = useI18n();
  const menuRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  const side = useListPlacement(menuRef, String(matches.length));

  // Eight options are taller than the list, so the arrow keys can reach one that is scrolled out of sight.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  return (
    <div
      ref={menuRef}
      className={`absolute left-0 right-0 flex flex-col rounded-sm border bg-card text-card-foreground shadow-lg overflow-hidden z-popover ${side}`}
    >
      <div
        id={listId}
        role="listbox"
        aria-label={t('item_create.existing_tags')}
        className="max-h-60 overflow-y-auto"
      >
        {matches.map((tag, index) => (
          <button
            key={tag}
            data-testid="tag-option"
            id={tagOptionId(listId, index)}
            ref={index === activeIndex ? activeRef : undefined}
            role="option"
            aria-selected={index === activeIndex}
            type="button"
            tabIndex={-1}
            // Keeps the focus, and on a phone the keyboard, in the field; its blur would close the list under the click.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChoose(tag)}
            className={`block max-sm:min-h-11 w-full text-left px-3 py-2 text-sm break-words hover:bg-primary/10 ${
              index === activeIndex ? 'bg-primary/10' : ''
            }`}
          >
            {tag}
          </button>
        ))}
      </div>
    </div>
  );
}
