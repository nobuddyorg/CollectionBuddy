'use client';

import { useLayoutEffect, useState, type RefObject } from 'react';

import { scrollerOf } from '../../lib/scrollerOf';
import { listPlacement } from './listPlacement';

/** What is visible of the page around `element`: the dialog's scrolling body cuts the list off, not only the window. */
function viewAround(element: Element) {
  const scroller = scrollerOf(element)?.getBoundingClientRect();
  return {
    top: Math.max(0, scroller?.top ?? 0),
    bottom: Math.min(window.innerHeight, scroller?.bottom ?? Infinity),
  };
}

/** Keeps a field's list in view, on the side with room and no higher than it; its parent element is what it hangs from. */
export function useListPlacement(
  menuRef: RefObject<HTMLDivElement | null>,
  /** Changes whenever what the list shows does; `null` while there is none. */
  content: string | null,
): 'top-full mt-1' | 'bottom-full mb-1' {
  const [side, setSide] = useState<'below' | 'above'>('below');
  useLayoutEffect(() => {
    if (content === null) return;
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
  }, [menuRef, content]);
  return side === 'below' ? 'top-full mt-1' : 'bottom-full mb-1';
}
