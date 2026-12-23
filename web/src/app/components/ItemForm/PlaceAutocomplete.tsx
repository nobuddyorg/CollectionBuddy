'use client';
import { useEffect, useId, useLayoutEffect, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { isQueryLongEnough, usePhotonSearch } from './usePhoton';
import type { Coordinates } from '../../lib/coordinates';
import { fieldClasses } from '../ui/fieldClasses';
import { MAX_PLACE_LENGTH } from '../../lib/textLimits';

const MENU_MESSAGE_CLASSES = 'px-3 py-2 text-sm text-muted-foreground';

// `onChange` reports null coords for hand-typed edits, so stale coordinates never outlive their name.
export function PlaceAutocomplete({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (value: string, coords: Coordinates | null) => void;
}) {
  const { t, tCount, language } = useI18n();
  const {
    setQuery,
    setFocus,
    results,
    loading,
    error,
    showMenu,
    activeIndex,
    dropdownRef,
    inputRef,
    menuRef,
    choose,
    onKeyDown,
    formatDisplay,
  } = usePhotonSearch({
    language,
    onPick: (choice) => onChange(choice.label, choice.coords),
  });
  const listId = useId();

  useEffect(() => {
    setQuery(value);
  }, [value, setQuery]);

  // What the menu shows once a search has settled; a search still running has nothing to announce yet.
  const settled = showMenu && !loading;
  const showOptions = settled && !error && results.length > 0;
  const showNoResults = settled && !error && results.length === 0;

  let announcement = '';
  if (settled && error) announcement = t('item_create.search_error');
  if (showNoResults) announcement = t('item_create.no_results');
  if (showOptions) {
    announcement = tCount('item_list.results_count', { count: results.length });
  }

  // Positioned absolute inside the anchor, so it scrolls with the input; only below/above is recomputed, before paint.
  const [placement, setPlacement] = useState<'below' | 'above'>('below');
  useLayoutEffect(() => {
    if (!showMenu) return;
    const compute = () => {
      const inputRect = inputRef.current!.getBoundingClientRect();
      const menuHeight = menuRef.current!.offsetHeight;
      const spaceBelow = window.innerHeight - inputRect.bottom;
      setPlacement(
        spaceBelow < menuHeight && inputRect.top > spaceBelow
          ? 'above'
          : 'below',
      );
    };
    compute();
    window.addEventListener('resize', compute);
    return () => window.removeEventListener('resize', compute);
  }, [showMenu, results.length, loading, error, inputRef, menuRef]);

  return (
    <div className="relative" ref={dropdownRef}>
      <input
        id={id}
        data-testid="item-place"
        ref={inputRef}
        role="combobox"
        aria-expanded={showOptions}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          showOptions && activeIndex >= 0
            ? `${listId}-opt-${activeIndex}`
            : undefined
        }
        value={value}
        maxLength={MAX_PLACE_LENGTH}
        onChange={(event) => {
          const typed = event.target.value;
          onChange(typed, null);
          setFocus(isQueryLongEnough(typed));
        }}
        onFocus={() => {
          if (isQueryLongEnough(value)) setFocus(true);
        }}
        onKeyDown={onKeyDown}
        placeholder={t('item_create.place_placeholder')}
        className={fieldClasses()}
        autoComplete="off"
        autoCapitalize="words"
      />
      <span role="status" className="sr-only">
        {announcement}
      </span>

      {showMenu && (
        <div
          ref={menuRef}
          className={`absolute left-0 right-0 rounded-sm border bg-card text-card-foreground shadow-lg overflow-hidden z-popover ${
            placement === 'below' ? 'top-full mt-1' : 'bottom-full mb-1'
          }`}
        >
          {loading && (
            <div className={MENU_MESSAGE_CLASSES}>
              {t('item_create.searching')}
            </div>
          )}

          {settled && error && (
            <div data-testid="place-error" className={MENU_MESSAGE_CLASSES}>
              {t('item_create.search_error')}
            </div>
          )}

          {showOptions && (
            <div
              id={listId}
              role="listbox"
              aria-label={t('item_create.place')}
              className="max-h-60 overflow-y-auto"
            >
              {results.map((hit, i) => {
                const { city, line2 } = formatDisplay(hit.properties);
                return (
                  <button
                    key={hit.properties.osm_id}
                    data-testid="place-option"
                    id={`${listId}-opt-${i}`}
                    role="option"
                    aria-selected={i === activeIndex}
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                    }}
                    onClick={() => choose(hit)}
                    className={`block w-full text-left px-3 py-2 text-sm hover:bg-primary/10 ${
                      i === activeIndex ? 'bg-primary/10' : ''
                    }`}
                  >
                    <div className="font-medium">{city}</div>
                    <div className="opacity-70">{line2}</div>
                  </button>
                );
              })}
            </div>
          )}

          {showNoResults && (
            <div className={MENU_MESSAGE_CLASSES}>
              {t('item_create.no_results')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
