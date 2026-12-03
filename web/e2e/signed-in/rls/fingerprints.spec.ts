import { expect, test } from '../test';
import { SEED } from '../fixtures';
import { uniqueName } from '../helpers';
import {
  anonApi,
  apiAs,
  context,
  editorShare,
  expiredWindow,
  ownerEntryIn,
  share,
  unshare,
  viewerShare,
} from './helpers';

const MODEL = 'dinov2-small-int8';

// Photograph fingerprints (0040, #945) with real tokens: they follow the photograph's own audience, for reading, writing and the lookup.
test.describe('photograph fingerprints', () => {
  /** A unit vector no other test's fingerprint comes near, as pgvector's text form. */
  function randomFingerprint(): string {
    const values = Array.from({ length: 384 }, () => Math.random() - 0.5);
    const norm = Math.hypot(...values);
    return `[${values.map((value) => (value / norm).toFixed(5)).join(',')}]`;
  }

  /** An entry of the owner's in the fingerprint collection, with one photo record; no bytes are needed for these checks. */
  async function photographedEntry() {
    const { token, userId } = context();
    const { categoryId, itemId } = await ownerEntryIn({
      token,
      userId,
      category: SEED.fingerprintCategory,
      title: uniqueName('Wiedererkennung'),
    });
    const { data, error } = await apiAs(token)
      .from('images')
      .insert({
        item_id: itemId,
        path_full: `${userId}/${itemId}/${crypto.randomUUID()}.webp`,
      } as never)
      .select('id')
      .single();
    if (error) throw error;
    return { categoryId, itemId, imageId: data.id };
  }

  function insertFingerprint(
    token: string,
    row: { imageId: string; embedding: string; model?: string },
  ) {
    return apiAs(token)
      .from('image_embeddings')
      .insert({
        image_id: row.imageId,
        model: row.model ?? MODEL,
        embedding: row.embedding,
      });
  }

  async function fingerprintsOf(token: string, imageId: string) {
    const { data, error } = await apiAs(token)
      .from('image_embeddings')
      .select('image_id')
      .eq('image_id', imageId);
    if (error) throw error;
    return data;
  }

  async function lookUp(token: string, embedding: string): Promise<string[]> {
    const { data, error } = await apiAs(token).rpc('find_similar_photographs', {
      query_embedding: embedding,
      model_name: MODEL,
      match_count: 24,
    });
    if (error) throw error;
    return data.map((row: { item_id: string }) => row.item_id);
  }

  async function unindexed(token: string): Promise<string[]> {
    const { data, error } = await apiAs(token).rpc(
      'list_unindexed_photographs',
      { model_name: MODEL },
    );
    if (error) throw error;
    return data.map((row: { image_id: string }) => row.image_id);
  }

  async function removeEntry(itemId: string) {
    const { error } = await apiAs(context().token)
      .from('items')
      .delete()
      .eq('id', itemId);
    if (error) throw error;
  }

  test('the owner fingerprints a photograph and finds its entry first, once and only for that model', async () => {
    const { token } = context();
    const { itemId, imageId } = await photographedEntry();
    const embedding = randomFingerprint();
    try {
      expect(await unindexed(token)).toContain(imageId);

      const { error } = await insertFingerprint(token, { imageId, embedding });
      expect(error).toBeNull();

      expect(await unindexed(token)).not.toContain(imageId);
      expect((await lookUp(token, embedding))[0]).toBe(itemId);

      const { error: twice } = await insertFingerprint(token, {
        imageId,
        embedding,
      });
      expect(twice).toMatchObject({ code: '23505' });
      const { error: unknownModel } = await insertFingerprint(token, {
        imageId,
        embedding,
        model: 'any-other-model',
      });
      expect(unknownModel).toMatchObject({ code: '23514' });
    } finally {
      await removeEntry(itemId);
    }
  });

  // A stranger's own lookups run against real rows of the owner's, so only the policies keep them out.
  test('a stranger reads, writes and finds nothing of the owner’s', async () => {
    const { token, otherToken } = context();
    const { itemId, imageId } = await photographedEntry();
    const embedding = randomFingerprint();
    try {
      expect(
        (await insertFingerprint(token, { imageId, embedding })).error,
      ).toBeNull();

      expect(await fingerprintsOf(otherToken, imageId)).toEqual([]);
      expect(await lookUp(otherToken, embedding)).not.toContain(itemId);
      expect(await unindexed(otherToken)).not.toContain(imageId);

      const { itemId: secondId, imageId: secondImage } =
        await photographedEntry();
      try {
        const { error } = await insertFingerprint(otherToken, {
          imageId: secondImage,
          embedding,
        });
        expect(error).toMatchObject({ code: '42501' });
        expect(await fingerprintsOf(token, secondImage)).toEqual([]);
      } finally {
        await removeEntry(secondId);
      }
    } finally {
      await removeEntry(itemId);
    }
  });

  test('a viewer reads and finds the owner’s fingerprints but writes and deletes none, and the revocation ends the lookup', async () => {
    const { token, otherToken } = context();
    const { categoryId, itemId, imageId } = await photographedEntry();
    const embedding = randomFingerprint();
    try {
      expect(
        (await insertFingerprint(token, { imageId, embedding })).error,
      ).toBeNull();
      const shareId = await viewerShare(token, categoryId);
      try {
        expect(await fingerprintsOf(otherToken, imageId)).toHaveLength(1);
        expect((await lookUp(otherToken, embedding))[0]).toBe(itemId);

        const { error: deleteError } = await apiAs(otherToken)
          .from('image_embeddings')
          .delete()
          .eq('image_id', imageId);
        expect(deleteError).toMatchObject({ code: '42501' });
        expect(await fingerprintsOf(token, imageId)).toHaveLength(1);

        const { itemId: secondId, imageId: secondImage } =
          await photographedEntry();
        try {
          expect(await unindexed(otherToken)).not.toContain(secondImage);
          const { error } = await insertFingerprint(otherToken, {
            imageId: secondImage,
            embedding,
          });
          expect(error).toMatchObject({ code: '42501' });
        } finally {
          await removeEntry(secondId);
        }
      } finally {
        await unshare(token, shareId);
      }

      // The fingerprint is still there for its owner, so this is the revocation itself.
      expect(await fingerprintsOf(token, imageId)).toHaveLength(1);
      expect(await fingerprintsOf(otherToken, imageId)).toEqual([]);
      expect(await lookUp(otherToken, embedding)).not.toContain(itemId);
    } finally {
      await removeEntry(itemId);
    }
  });

  test('an expired grant finds nothing, exactly like no grant at all', async () => {
    const { token, otherToken } = context();
    const { categoryId, itemId, imageId } = await photographedEntry();
    const embedding = randomFingerprint();
    try {
      expect(
        (await insertFingerprint(token, { imageId, embedding })).error,
      ).toBeNull();
      const shareId = await share({
        token,
        categoryId,
        invitedEmail: SEED.other.email,
        window: expiredWindow(),
      });
      try {
        expect(await fingerprintsOf(otherToken, imageId)).toEqual([]);
        expect(await lookUp(otherToken, embedding)).not.toContain(itemId);
      } finally {
        await unshare(token, shareId);
      }
    } finally {
      await removeEntry(itemId);
    }
  });

  test('an editor fingerprints a photograph of the owner’s entry, which the owner then finds', async () => {
    const { token, otherToken } = context();
    const { categoryId, itemId, imageId } = await photographedEntry();
    const embedding = randomFingerprint();
    try {
      const shareId = await editorShare(token, categoryId);
      try {
        expect(await unindexed(otherToken)).toContain(imageId);
        const { error } = await insertFingerprint(otherToken, {
          imageId,
          embedding,
        });
        expect(error).toBeNull();
      } finally {
        await unshare(token, shareId);
      }
      expect((await lookUp(token, embedding))[0]).toBe(itemId);
    } finally {
      await removeEntry(itemId);
    }
  });

  test('a fingerprint goes with its photograph', async () => {
    const { token } = context();
    const { itemId, imageId } = await photographedEntry();
    const embedding = randomFingerprint();
    try {
      expect(
        (await insertFingerprint(token, { imageId, embedding })).error,
      ).toBeNull();
      const { error } = await apiAs(token)
        .from('images')
        .delete()
        .eq('id', imageId);
      expect(error).toBeNull();
      expect(await lookUp(token, embedding)).not.toContain(itemId);
    } finally {
      await removeEntry(itemId);
    }
  });

  test('a signed-out visitor can neither read fingerprints nor look anything up', async () => {
    const { error: readError } = await anonApi()
      .from('image_embeddings')
      .select('image_id')
      .limit(1);
    expect(readError).toMatchObject({ code: '42501' });
    const { error: rpcError } = await anonApi().rpc(
      'find_similar_photographs',
      {
        query_embedding: randomFingerprint(),
        model_name: MODEL,
      },
    );
    expect(rpcError).toMatchObject({ code: '42501' });
    const fingerprint = randomFingerprint();
    const { error: distanceError } = await anonApi().rpc(
      'fingerprint_distance',
      { a: fingerprint, b: fingerprint },
    );
    expect(distanceError).toMatchObject({ code: '42501' });
  });

  // 0041: the hosted project gives no role here schema extensions, where pgvector's type and operator live.
  test('a signed-in caller compares fingerprints with no access to schema extensions, and only of the right length', async () => {
    const api = apiAs(context().token);
    const fingerprint = randomFingerprint();

    const { data, error } = await api.rpc('fingerprint_distance', {
      a: fingerprint,
      b: fingerprint,
    });
    expect(error).toBeNull();
    expect(data).toBeCloseTo(0, 3);

    const { error: shortError } = await api.rpc('fingerprint_distance', {
      a: '[1,0,0]',
      b: '[0,1,0]',
    });
    expect(shortError).toMatchObject({
      code: '22000',
      message: 'expected 384 dimensions, not 3',
    });
  });
});
