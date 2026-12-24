import { clearCollection, fileEntry, freshCollector } from '../collectors';
import { SEED } from '../fixtures';
import { expect, test } from '../test';
import { anonApi, apiAs, share } from './helpers';

// A row naming no stored object counts as the bucket's 5 MiB cap.
const UNSTORED_ROW_BYTES = 5_242_880;

test.describe('own_photo_usage', () => {
  test('counts the owner’s photographs, an editor’s among them, and nothing towards the editor', async ({}, testInfo) => {
    const collector = (role: string) =>
      freshCollector(
        `e2e-photo-usage-${role}-${testInfo.parallelIndex}@collectionbuddy.test`,
        SEED.photoQuota.password,
      );
    const owner = await collector('owner');
    const editor = await collector('editor');
    const usageOf = async (token: string) => {
      const { data, error } = await apiAs(token)
        .rpc('own_photo_usage')
        .single();
      if (error) throw error;
      return data;
    };

    try {
      expect(await usageOf(owner.token)).toEqual({
        photo_count: 0,
        used_bytes: 0,
      });

      const { data: category, error: categoryError } = await apiAs(owner.token)
        .from('categories')
        .insert({ name: 'photo-usage-probe' })
        .select('id')
        .single();
      if (categoryError) throw categoryError;
      const itemId = await fileEntry(apiAs(owner.token), {
        categoryId: category.id,
        fields: { title: 'Usage probe' },
      });
      await share({
        token: owner.token,
        categoryId: category.id,
        invitedEmail: editor.email,
        role: 'editor',
      });
      for (const { token, userId } of [owner, editor]) {
        const { error } = await apiAs(token)
          .from('images')
          .insert({
            item_id: itemId,
            path_full: `${userId}/${itemId}/usage-probe.webp`,
          });
        expect(error).toBeNull();
      }

      const { data: readable } = await apiAs(editor.token)
        .from('images')
        .select('id');
      expect(readable).toHaveLength(2);
      expect(await usageOf(editor.token)).toEqual({
        photo_count: 0,
        used_bytes: 0,
      });
      expect(await usageOf(owner.token)).toEqual({
        photo_count: 2,
        used_bytes: 2 * UNSTORED_ROW_BYTES,
      });
    } finally {
      await clearCollection(owner.client, owner.userId);
    }
  });

  test('a visitor who is not signed in cannot ask', async () => {
    const { error } = await anonApi().rpc('own_photo_usage');

    expect(error).toMatchObject({
      code: '42501',
      message: 'permission denied for function own_photo_usage',
    });
  });
});
