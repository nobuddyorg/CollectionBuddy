'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { scrollerOf } from '../../lib/scrollerOf';
import { listPlacement } from './listPlacement';

export const tagOptionId = (listId: string, index: number) =>
  `${listId}-opt-${index}`;

/** What is visible of the page around `element`: the dialog's scrolling body cuts the list off, not only the window. */
function viewAround(element: Element) {
  const scroller = scrollerOf(element)?.getBoundingClientRect();
  return {
    top: Math.max(0, scroller?.top ?? 0),
    bottom: Math.min(window.innerHeight, scroller?.bottom ?? Infinity),
  };
}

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

  const [side, setSide] = useState<'below' | 'above'>('below');
  useLayoutEffect(() => {
    const compute = () => {
      const menu = menuRef.current!;
      // Measured without the last limit, or a list once cut short would never grow again.
      menu.style.maxHeight = '';
      const placement = listPlacement({
        field: menu.parentElement!.getBoundingClientRect(),
        view: viewAround(menu),
        wanted: menu.offsetHeight,
      });
      menu.style.maxHeight = `${placement.room}px`;
      setSide(placement.side);
    };
    compute();
    window.addEventListener('resize', compute);
    return () => window.removeEventListener('resize', compute);
  }, [matches.length]);

  // Eight options are taller than the list, so the arrow keys can reach one that is scrolled out of sight.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  return (
    <div
      ref={menuRef}
      className={`absolute left-0 right-0 flex flex-col rounded-sm border bg-card text-card-foreground shadow-lg overflow-hidden z-popover ${
        side === 'below' ? 'top-full mt-1' : 'bottom-full mb-1'
      }`}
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
            className={`block w-full text-left px-3 py-2 text-sm break-words hover:bg-primary/10 ${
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
