'use client';

import { useEffect, useState } from 'react';

import { listCategoryTags } from '../../data/tags';

/** The collection's tags, most used first, read once per open form; empty until then, and after a failed read. */
export function useCategoryTags(categoryId: string): string[] {
  const [tags, setTags] = useState<string[]>([]);

  useEffect(() => {
    let stale = false;
    void listCategoryTags(categoryId).then(({ data, error }) => {
      if (stale) return;
      if (data === null) {
        console.error('reading the collection’s tags failed', error);
        return;
      }
      setTags(data);
    });
    return () => {
      stale = true;
    };
  }, [categoryId]);

  return tags;
}
