'use client';

import { useEffect, useRef, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';

/** An entry's description, two lines of it until the rest is asked for, so the cards of a row stay alike. */
export function ItemDescription({ text }: { text: string }) {
  const { t } = useI18n();
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isCut, setIsCut] = useState(false);

  useEffect(() => {
    // Shown whole, nothing is cut, and the way back must not disappear for it.
    if (isOpen) return;
    const element = paragraph.current!;
    const observer = new ResizeObserver(() =>
      setIsCut(element.scrollHeight > element.clientHeight),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [isOpen, text]);

  return (
    <div className="text-sm leading-relaxed text-muted-foreground">
      <p
        ref={paragraph}
        data-testid="item-card-description"
        className={`whitespace-pre-line break-words ${isOpen ? '' : 'line-clamp-2'}`}
      >
        {text}
      </p>
      {isCut && (
        <button
          type="button"
          data-testid="item-card-description-toggle"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className="-mb-2 min-h-11 text-foreground underline underline-offset-2"
        >
          {isOpen ? t('item_list.show_less') : t('item_list.show_more')}
        </button>
      )}
    </div>
  );
}
