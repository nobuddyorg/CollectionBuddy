import { readAllKeysetPages, type ReadResult } from '../lib/pages';
import { supabase } from '../supabase';
import { POSTGREST_MAX_ROWS } from './postgrestLimits';

/** One photograph's fingerprint as `image_embeddings` stores it: pgvector's text form. */
export type FingerprintRow = {
  imageId: string;
  model: string;
  embedding: string;
};

/** A photograph the caller may fingerprint that has none of the current model yet. */
export type UnindexedPhotograph = {
  image_id: string;
  path_full: string;
  path_thumb: string | null;
};

/** The best photograph of one entry that looks like the query, with what its card shows. */
export type SimilarEntry = {
  item_id: string;
  title: string;
  place: string | null;
  category_id: string | null;
  category_name: string | null;
  image_id: string;
  path_full: string;
  path_thumb: string | null;
  distance: number;
};

/** Stores fingerprints in one request; one another device stored meanwhile is kept, not a conflict. */
export function insertFingerprints(rows: FingerprintRow[]) {
  return supabase.from('image_embeddings').upsert(
    rows.map((row) => ({
      image_id: row.imageId,
      model: row.model,
      embedding: row.embedding,
    })),
    { onConflict: 'image_id,model', ignoreDuplicates: true },
  );
}

/** Every photograph the caller may fingerprint and no fingerprint of `model` covers, walked by id. */
export function listUnindexedPhotographs(
  model: string,
): Promise<ReadResult<UnindexedPhotograph[]>> {
  return readAllKeysetPages<UnindexedPhotograph>(POSTGREST_MAX_ROWS, (after) =>
    supabase
      .rpc('list_unindexed_photographs', {
        model_name: model,
        ...(after && { after_id: after.image_id }),
      })
      .limit(POSTGREST_MAX_ROWS)
      .overrideTypes<UnindexedPhotograph[], { merge: false }>(),
  );
}

/** The entries, nearest first, whose photographs look most like the query fingerprint, from every collection the caller reads. */
export function findSimilarEntries(query: {
  embedding: string;
  model: string;
  count: number;
}) {
  return supabase
    .rpc('find_similar_photographs', {
      query_embedding: query.embedding,
      model_name: query.model,
      match_count: query.count,
    })
    .overrideTypes<SimilarEntry[], { merge: false }>();
}
