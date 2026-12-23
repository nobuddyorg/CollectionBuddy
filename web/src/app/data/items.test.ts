import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createItemsInCategory,
  deleteItem,
  rawListCategoryPlaces,
  rawUpdateItemsPlace,
  updateItem,
} from './items';
import { likePatternFor } from './itemSearch';
import { paramsOf, requestOf } from './postgrestRequest.test-support';

describe('the query behind the map', () => {
  const mapQuery = (search: string) =>
    paramsOf(
      rawListCategoryPlaces({ categoryId: 'cat-1', search, from: 0, to: 999 }),
    );

  it('calls the grouped-places RPC as a GET, with the category and a raw LIKE pattern', () => {
    const params = mapQuery('coin');
    expect(params.get('cat_id')).toBe('cat-1');
    expect(params.get('like_pattern')).toBe('%coin%');
    const request = requestOf(
      rawListCategoryPlaces({
        categoryId: 'cat-1',
        search: 'coin',
        from: 0,
        to: 999,
      }),
    );
    expect(request.method).toBe('GET');
    // Naming the wrong function is a 404 at runtime and nothing at compile time.
    expect(request.url.pathname).toMatch(/\/rpc\/list_category_places$/);
  });

  // PostgREST truncates an unranged function result at max_rows without an error.
  it('asks the grouped-places RPC for exactly the page it is given', () => {
    const params = paramsOf(
      rawListCategoryPlaces({
        categoryId: 'cat-1',
        search: '',
        from: 1000,
        to: 1999,
      }),
    );
    expect(params.get('offset')).toBe('1000');
    expect(params.get('limit')).toBe('1000');
  });

  it('carries an abort signal through, and leaves it off when none is given', () => {
    const controller = new AbortController();
    const signalOf = (signal?: AbortSignal) =>
      requestOf(
        rawListCategoryPlaces({
          categoryId: 'cat-1',
          search: 'coin',
          from: 0,
          to: 999,
          signal,
        }),
      ).signal;

    expect(signalOf(controller.signal)).toBe(controller.signal);
    expect(signalOf()).toBeUndefined();
  });

  it('omits like_pattern rather than sending it as the literal text "null"', () => {
    expect(mapQuery('').has('like_pattern')).toBe(false);
    expect(mapQuery('ab').has('like_pattern')).toBe(false);
  });

  it('narrows the map by the same escaping and minimum length as the list', () => {
    expect(mapQuery('coin').get('like_pattern')).toBe(likePatternFor('coin'));
    expect(mapQuery('50%').get('like_pattern')).toBe(likePatternFor('50%'));
  });
});

describe('the queries behind creating, editing and deleting an entry', () => {
  const fields = {
    title: 'Sixpence',
    description: null,
    place: null,
    place_lat: null,
    place_lng: null,
    tags: [],
  };

  // One request is one transaction: an entry whose link fails is never left behind in no category.
  it('creates entries and their links through one RPC call, naming the category', () => {
    const entry = { ...fields, id: 'new-entry' };
    const request = requestOf(createItemsInCategory('cat-1', [entry]));

    expect(request.url.pathname).toMatch(/\/rpc\/create_items_in_category$/);
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({
      target_category_id: 'cat-1',
      entries: [entry],
    });
  });

  // A client sending its own user_id would hand the row to whoever it named.
  it("sends an import batch with the caller's ids and timestamps, and never a user_id", () => {
    const rows = [
      { ...fields, id: 'a', created_at: '2026-01-01T00:00:00.000Z' },
      { ...fields, id: 'b', created_at: '2026-01-01T00:00:00.001Z' },
    ];
    const request = requestOf(createItemsInCategory('cat-1', rows));

    expect(request.body).toEqual({
      target_category_id: 'cat-1',
      entries: rows,
    });
  });

  it('updates exactly the named row and reads back every field the list shows', () => {
    const request = requestOf(updateItem('item-1', { title: 'Renamed' }));

    expect(request.url.pathname).toMatch(/\/items$/);
    expect(request.method).toBe('PATCH');
    expect(request.url.searchParams.get('id')).toBe('eq.item-1');
    expect(request.url.searchParams.get('select')).toBe(
      'id,title,description,place,place_lat,place_lng,tags',
    );
    expect(request.body).toEqual({ title: 'Renamed' });
    expect(request.headers.get('Accept')).toContain('pgrst.object');
  });

  // The place too: an entry given another one while the map looked this one up must not be pinned here.
  it('writes one place over a whole chunk of ids in a single request, only where the entry still names it', () => {
    const request = requestOf(
      rawUpdateItemsPlace({
        place: 'Wien, Österreich',
        ids: ['a', 'b'],
        payload: { place_lat: 1.5, place_lng: 2.5 },
      }),
    );

    expect(request.url.pathname).toMatch(/\/items$/);
    expect(request.method).toBe('PATCH');
    expect(request.url.searchParams.get('id')).toBe('in.(a,b)');
    expect(request.url.searchParams.get('place')).toBe('eq.Wien, Österreich');
    expect(request.body).toEqual({ place_lat: 1.5, place_lng: 2.5 });
  });
});

describe('deleteItem', () => {
  type Request = { method: string; url: URL };

  /** Answers each request in turn, and records it. */
  function answers(...responses: [status: number, body: unknown][]) {
    const requests: Request[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      requests.push({
        method: init!.method!,
        url: new URL(input as string),
      });
      const [status, body] = responses[requests.length - 1];
      return new Response(JSON.stringify(body), { status });
    });
    return requests;
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('deletes exactly the named row and asks for its id back', async () => {
    const requests = answers([200, [{ id: 'item-1' }]]);

    await expect(deleteItem('item-1')).resolves.toEqual({ error: null });

    expect(requests).toHaveLength(1);
    const [{ method, url }] = requests;
    expect(method).toBe('DELETE');
    expect(url.pathname).toMatch(/\/items$/);
    expect(url.searchParams.get('id')).toBe('eq.item-1');
    expect(url.searchParams.get('select')).toBe('id');
  });

  it('passes a refused delete on without asking after the entry', async () => {
    const requests = answers([403, { code: '42501', message: 'denied' }]);

    const { error } = await deleteItem('item-1');

    expect(error).toMatchObject({ message: 'denied' });
    expect(requests).toHaveLength(1);
  });

  // The collection's own delete, committed first, cascades to the entries only it held.
  it("counts an entry its collection's delete already took as deleted", async () => {
    const requests = answers([200, []], [200, []]);

    await expect(deleteItem('item-1')).resolves.toEqual({ error: null });

    const { method, url } = requests[1];
    expect(method).toBe('GET');
    expect(url.pathname).toMatch(/\/items$/);
    expect(url.searchParams.get('id')).toBe('eq.item-1');
    expect(url.searchParams.get('select')).toBe('id');
  });

  // RLS refuses a delete by matching no row, which reports no error of its own.
  it('fails when no row was deleted while the entry can still be read', async () => {
    answers([200, []], [200, [{ id: 'item-1' }]]);

    const { error } = await deleteItem('item-1');

    expect(error).toEqual(new Error('Entry item-1 was not deleted'));
  });

  it('fails when no row was deleted and the entry cannot be looked up', async () => {
    answers([200, []], [400, { message: 'offline' }]);

    const { error } = await deleteItem('item-1');

    expect(error).toMatchObject({ message: 'offline' });
  });
});
