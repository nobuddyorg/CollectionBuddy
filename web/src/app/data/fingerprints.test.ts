import { afterEach, describe, expect, it, vi } from 'vitest';

import { supabase } from '../supabase';
import {
  findSimilarEntries,
  insertFingerprints,
  listUnindexedPhotographs,
  type UnindexedPhotograph,
} from './fingerprints';
import { requestOf } from './postgrestRequest.test-support';

type Answer = { data: UnindexedPhotograph[] | null; error: unknown };

const realRpc = supabase.rpc.bind(supabase);

// The real builder records its URL and body; only the network round trip is answered here.
function answerRpcPages(answer: (page: number) => Answer) {
  const requests: ReturnType<typeof requestOf>[] = [];
  const rpc = vi
    .spyOn(supabase, 'rpc')
    .mockImplementation((name: string, args?: object) => {
      const builder = realRpc(name as never, args as never);
      Object.assign(builder, {
        then: (resolve: (value: Answer) => unknown) => {
          requests.push(requestOf(builder));
          return Promise.resolve(answer(requests.length - 1)).then(resolve);
        },
      });
      return builder as never;
    });
  return { rpc, requests };
}

const photograph = (n: number): UnindexedPhotograph => ({
  image_id: `image-${String(n).padStart(4, '0')}`,
  path_full: `uid/item-${n}/full.webp`,
  path_thumb: `uid/item-${n}/thumb.webp`,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('insertFingerprints', () => {
  const rows = [
    { imageId: 'image-1', model: 'dinov2-small-int8', embedding: '[0.1,0.2]' },
    { imageId: 'image-2', model: 'dinov2-small-int8', embedding: '[0.3,0.4]' },
  ];

  it("stores every fingerprint in one request, in the table's own column names", () => {
    const request = requestOf(insertFingerprints(rows));

    expect(request.method).toBe('POST');
    expect(request.url.pathname).toMatch(/\/image_embeddings$/);
    expect(request.body).toEqual([
      {
        image_id: 'image-1',
        model: 'dinov2-small-int8',
        embedding: '[0.1,0.2]',
      },
      {
        image_id: 'image-2',
        model: 'dinov2-small-int8',
        embedding: '[0.3,0.4]',
      },
    ]);
  });

  // Another device may have fingerprinted the same photograph meanwhile; its row is kept, never an error.
  it('keeps a fingerprint already stored for the same photograph and model', () => {
    const request = requestOf(insertFingerprints(rows));

    expect(request.url.searchParams.get('on_conflict')).toBe('image_id,model');
    expect(request.headers.get('Prefer')).toContain(
      'resolution=ignore-duplicates',
    );
    expect(request.headers.get('Prefer')).not.toContain('merge-duplicates');
  });
});

describe('listUnindexedPhotographs', () => {
  it("asks the RPC for the model's unindexed photographs, a capped page from the start", async () => {
    const { rpc, requests } = answerRpcPages(() => ({
      data: [photograph(1), photograph(2)],
      error: null,
    }));

    const listed = await listUnindexedPhotographs('dinov2-small-int8');

    expect(listed).toEqual({
      data: [photograph(1), photograph(2)],
      error: null,
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(requests[0].url.pathname).toMatch(
      /\/rpc\/list_unindexed_photographs$/,
    );
    expect(requests[0].body).toEqual({ model_name: 'dinov2-small-int8' });
    expect(requests[0].url.searchParams.get('limit')).toBe('1000');
  });

  it('reads past the row cap, each page strictly after the last photograph read', async () => {
    const full = Array.from({ length: 1000 }, (_, index) => photograph(index));
    const { requests } = answerRpcPages((page) => ({
      data: page === 0 ? full : [photograph(1000)],
      error: null,
    }));

    const listed = await listUnindexedPhotographs('dinov2-small-int8');

    expect(listed.data).toEqual([...full, photograph(1000)]);
    expect(requests).toHaveLength(2);
    expect(requests[1].body).toEqual({
      model_name: 'dinov2-small-int8',
      after_id: full[999].image_id,
    });
    expect(requests[1].url.searchParams.get('limit')).toBe('1000');
  });

  // A partial list would read as "everything else is indexed", and the rest would never be.
  it('hands back a failed page instead of the photographs read before it', async () => {
    const failure = new Error('page failed');
    const full = Array.from({ length: 1000 }, (_, index) => photograph(index));
    answerRpcPages((page) =>
      page === 0 ? { data: full, error: null } : { data: null, error: failure },
    );

    expect(await listUnindexedPhotographs('dinov2-small-int8')).toEqual({
      data: null,
      error: failure,
    });
  });
});

describe('findSimilarEntries', () => {
  it('sends only the fingerprint, its model and how many entries to the RPC', () => {
    const request = requestOf(
      findSimilarEntries({
        embedding: '[0.1,0.2]',
        model: 'dinov2-small-int8',
        count: 12,
      }),
    );

    expect(request.method).toBe('POST');
    expect(request.url.pathname).toMatch(/\/rpc\/find_similar_photographs$/);
    expect(request.body).toEqual({
      query_embedding: '[0.1,0.2]',
      model_name: 'dinov2-small-int8',
      match_count: 12,
    });
  });
});
