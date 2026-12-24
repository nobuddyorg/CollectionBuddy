import { describe, expect, it, vi } from 'vitest';

import { supabase } from '../supabase';
import { paramsOf, requestOf } from './postgrestRequest.test-support';
import { listCategoryTags, listEntryTags } from './tags';

function mockTags(answer: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(answer);
  vi.spyOn(supabase, 'rpc').mockImplementation(rpc);
  return rpc;
}

describe('listCategoryTags', () => {
  it('answers with the collection’s tags in the order they came, most used first', async () => {
    const rpc = mockTags({
      data: [
        { tag: 'silver', uses: 12 },
        { tag: 'Bavaria', uses: 3 },
      ],
      error: null,
    });

    expect(await listCategoryTags('cat-1')).toEqual({
      data: ['silver', 'Bavaria'],
      error: null,
    });
    expect(rpc).toHaveBeenCalledWith('list_category_tags', { cat_id: 'cat-1' });
  });

  it('hands a refusal on', async () => {
    const error = new Error('offline');
    mockTags({ data: null, error });

    expect(await listCategoryTags('cat-1')).toEqual({ data: null, error });
  });
});

describe('listEntryTags', () => {
  it('asks for the tags of just these entries', () => {
    const query = listEntryTags(['item-1', 'item-2']);

    expect(requestOf(query).url.pathname).toMatch(/\/items$/);
    expect(paramsOf(query).get('select')).toBe('id,tags');
    expect(paramsOf(query).get('id')).toBe('in.(item-1,item-2)');
  });
});
