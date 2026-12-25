'use client';

import { useRef } from 'react';

import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';
import { fieldClasses } from '../ui/fieldClasses';

export function SearchInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const clear = () => {
    onChange('');
    inputRef.current!.focus();
  };
  return (
    <div className="relative flex w-full items-center">
      <Icon
        icon={IconType.Search}
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <input
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        data-testid="search-input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={t('item_list.search_placeholder')}
        placeholder={t('item_list.search_placeholder')}
        className={fieldClasses('pl-9 pr-11')}
      />
      {/* The only clear button: the browser's own is suppressed in globals.css. */}
      {value && (
        <button
          type="button"
          data-testid="search-clear"
          onClick={clear}
          className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center"
          aria-label={t('item_list.search_clear')}
        >
          <Icon icon={IconType.Close} className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
