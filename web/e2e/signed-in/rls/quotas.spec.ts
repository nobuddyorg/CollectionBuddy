import { expect, test } from '../test';
import { SEED } from '../fixtures';
import { clearCollection, fileEntry, freshCollector } from '../collectors';
import {
  apiAs,
  context,
  editorShare,
  ownedCategoryId,
  seededEntryId,
  share,
  unshare,
} from './helpers';
import { startMultipartUpload } from './s3';

// Each over-the-limit write is one statement refused whole, so nothing persists for parallel specs to see.
test.describe('per-owner quotas', () => {
  test('a write that would pass 50,000 entries is refused, with the quota code', async () => {
    const { token } = context();

    const { error } = await apiAs(token)
      .from('items')
      .insert(Array.from({ length: 50_001 }, () => ({ title: 'q' })));

    expect(error?.code).toBe('PT507');
    expect(error?.message).toBe('entry quota of 50000 reached');
  });

  // The form and the import create entries through create_items_in_category; each entry is the caller's own row, so the caller's ceiling applies.
  test('entries created in a shared collection meet the caller’s own ceiling, owner and editor alike', async ({}, testInfo) => {
    test.setTimeout(120_000);
    // Collectors of their own, filled to just under the ceiling, so an app-sized batch crosses it without touching another spec.
    const { password } = SEED.entryQuota;
    const collector = async (role: string) => {
      const email = `e2e-entry-quota-${role}-${testInfo.parallelIndex}@collectionbuddy.test`;
      return freshCollector(email, password);
    };
    const owner = await collector('owner');
    const editor = await collector('editor');
    const fill = async (token: string) => {
      for (let batch = 0; batch < 5; batch += 1) {
        const { error } = await apiAs(token)
          .from('items')
          .insert(Array.from({ length: 9_990 }, () => ({ title: 'fill' })));
        if (error) throw error;
      }
    };

    const { data: category, error: categoryError } = await apiAs(owner.token)
      .from('categories')
      .insert({ name: 'quota-rpc-probe' })
      .select('id')
      .single();
    if (categoryError) throw categoryError;
    const shareId = await share({
      token: owner.token,
      categoryId: category.id,
      invitedEmail: editor.email,
      role: 'editor',
    });
    const create = (callerToken: string, count: number) =>
      apiAs(callerToken).rpc('create_items_in_category', {
        target_category_id: category.id,
        entries: Array.from({ length: count }, (_, i) => ({
          title: `quota-rpc ${i}`,
        })),
      });

    try {
      await fill(owner.token);
      await fill(editor.token);

      for (const callerToken of [owner.token, editor.token]) {
        const { error } = await create(callerToken, 51);
        expect(error?.code).toBe('PT507');
        expect(error?.message).toBe('entry quota of 50000 reached');
      }

      // 49,950 plus 50 is exactly the ceiling.
      const { error } = await create(editor.token, 50);
      expect(error).toBeNull();
      const { data: created } = await apiAs(editor.token)
        .from('items')
        .select('user_id')
        .like('title', 'quota-rpc %');
      expect(created).toHaveLength(50);
      expect(new Set(created!.map((item) => item.user_id))).toEqual(
        new Set([editor.userId]),
      );
    } finally {
      // The editor's entries go while the grant still gives it write access to them.
      const { error: editorError } = await apiAs(editor.token)
        .from('items')
        .delete()
        .eq('user_id', editor.userId);
      if (editorError) throw editorError;
      await unshare(owner.token, shareId);
      await clearCollection(owner.client, owner.userId);
    }
  });

  test('text that would pass 10 MiB is refused, created or edited, by the owner or an editor', async ({}, testInfo) => {
    test.setTimeout(120_000);
    const owner = await freshCollector(
      `e2e-text-quota-owner-${testInfo.parallelIndex}@collectionbuddy.test`,
      SEED.entryQuota.password,
    );
    const { otherToken } = context();
    const api = apiAs(owner.token);

    try {
      // 1,048 entries of 10,000 bytes leave 5,760 under the ceiling.
      const { error: fillError } = await api.from('items').insert(
        Array.from({ length: 1_048 }, () => ({
          title: 't',
          description: 'd'.repeat(9_999),
        })),
      );
      expect(fillError).toBeNull();
      const { data: category, error: categoryError } = await api
        .from('categories')
        .insert({ name: 'text-quota-probe' })
        .select('id')
        .single();
      if (categoryError) throw categoryError;
      const itemId = await fileEntry(api, {
        categoryId: category.id,
        fields: { title: 'last', description: 'd'.repeat(5_756) },
      });
      await editorShare(owner.token, category.id);

      const { error: createError } = await api.rpc('create_items_in_category', {
        target_category_id: category.id,
        entries: [{ title: 'x' }],
      });
      expect(createError?.code).toBe('PT507');
      expect(createError?.message).toBe('text quota of 10 MiB reached');

      const describe = (callerToken: string, description: string) =>
        apiAs(callerToken)
          .from('items')
          .update({ description })
          .eq('id', itemId)
          .select('id');
      for (const callerToken of [owner.token, otherToken]) {
        const { error } = await describe(callerToken, 'd'.repeat(5_757));
        expect(error?.code).toBe('PT507');
      }

      // The same two callers shorten it, so only the growth was refused.
      for (const callerToken of [owner.token, otherToken]) {
        const { data, error } = await describe(callerToken, 'short');
        expect(error).toBeNull();
        expect(data).toEqual([{ id: itemId }]);
      }
    } finally {
      await clearCollection(owner.client, owner.userId);
    }
  });

  test('photographs that would pass 512 MiB are refused, however small the client says they are', async () => {
    const { otherToken, otherUserId } = context();
    const itemId = await seededEntryId({
      token: otherToken,
      ownerId: otherUserId,
      title: SEED.other.item,
    });

    // A row with nothing stored behind it counts as the bucket's 5 MiB cap, so 103 pass 512 MiB.
    const { error } = await apiAs(otherToken)
      .from('images')
      .insert(
        Array.from({ length: 103 }, (_, i) => ({
          item_id: itemId,
          path_full: `${otherUserId}/${itemId}/quota-probe-${i}.webp`,
          size_bytes: 1,
        })),
      );

    expect(error?.code).toBe('PT507');
    expect(error?.message).toBe('photo storage quota of 512 MiB reached');
  });

  test('a photograph and its thumbnail are recorded at the sizes Storage holds, not the size claimed', async () => {
    const { token, userId } = context();
    const { data: item } = await apiAs(token)
      .from('items')
      .insert({ title: `Quota size probe ${Date.now()}` })
      .select('id')
      .single();
    const path = `${userId}/${item!.id}/size-probe.png`;
    const thumbPath = `${userId}/${item!.id}/size-probe.thumb.png`;
    const bytes = new Uint8Array(1234);
    const thumbBytes = new Uint8Array(567);

    try {
      for (const [target, content] of [
        [path, bytes],
        [thumbPath, thumbBytes],
      ] as const) {
        const { error: uploadError } = await apiAs(token)
          .storage.from('item-images')
          .upload(target, new Blob([content], { type: 'image/png' }));
        expect(uploadError).toBeNull();
      }

      const { data: row, error } = await apiAs(token)
        .from('images')
        .insert({
          item_id: item!.id,
          path_full: path,
          path_thumb: thumbPath,
          size_bytes: 1,
        })
        .select('size_bytes, thumb_size_bytes')
        .single();

      expect(error).toBeNull();
      expect(row).toEqual({
        size_bytes: bytes.length,
        thumb_size_bytes: thumbBytes.length,
      });
    } finally {
      await apiAs(token).storage.from('item-images').remove([path, thumbPath]);
      await apiAs(token).from('items').delete().eq('id', item!.id);
    }
  });

  // Each lands in the database or on the disk without any quota counting it; the app uses none.
  test('an upload cannot carry a load of custom metadata, be signed in advance or start at the S3 endpoint', async () => {
    const { token, userId } = context();
    const api = apiAs(token);
    const { data: item } = await api
      .from('items')
      .insert({ title: `Upload extras probe ${Date.now()}` })
      .select('id')
      .single();
    const bucket = api.storage.from('item-images');
    const path = `${userId}/${item!.id}/extras-probe.png`;
    const photo = new Blob(['x'], { type: 'image/png' });

    try {
      const { error: metadataError } = await bucket.upload(path, photo, {
        metadata: { note: 'n'.repeat(1_024) },
      });
      expect(metadataError?.message).toContain('row-level security');
      const { error: signError } = await bucket.createSignedUploadUrl(path);
      expect(signError?.message).toContain('row-level security');
      const multipart = await startMultipartUpload(token, path);
      expect(await multipart.text()).toContain('row-level security');

      // The same path takes the photo on its own, so only the extras were refused.
      const { error: plainError } = await bucket.upload(path, photo);
      expect(plainError).toBeNull();
    } finally {
      await bucket.remove([path]);
      await api.from('items').delete().eq('id', item!.id);
    }
  });

  test('a write that would pass 1,000 categories is refused, with the quota code', async () => {
    const { otherToken } = context();

    const { error } = await apiAs(otherToken)
      .from('categories')
      .insert(
        Array.from({ length: 1001 }, (_, i) => ({ name: `quota-probe-${i}` })),
      );

    expect(error?.code).toBe('PT507');
    expect(error?.message).toBe('category quota of 1000 reached');
  });

  test('a write that would pass 1,000 shares is refused, with the quota code', async () => {
    const { otherToken, otherUserId } = context();
    const categoryId = await ownedCategoryId({
      token: otherToken,
      userId: otherUserId,
      name: SEED.other.category,
    });

    const { error } = await apiAs(otherToken)
      .from('category_shares')
      .insert(
        Array.from({ length: 1001 }, (_, i) => ({
          category_id: categoryId,
          invited_email: `quota-probe-${i}@collectionbuddy.test`,
        })),
      );

    expect(error?.code).toBe('PT507');
    expect(error?.message).toBe('share quota of 1000 reached');
  });

  test('an entry belongs to one collection: a second one is refused', async () => {
    const { otherToken } = context();
    const api = apiAs(otherToken);
    const { data: categories, error: categoriesError } = await api
      .from('categories')
      .insert([{ name: 'link-probe-home' }, { name: 'link-probe-second' }])
      .select('id');
    expect(categoriesError).toBeNull();
    const { data: item } = await api
      .from('items')
      .insert({ title: 'Link quota probe' })
      .select('id')
      .single();

    try {
      const [home, second] = categories!;
      const { error: homeError } = await api
        .from('item_categories')
        .insert({ item_id: item!.id, category_id: home.id });
      expect(homeError).toBeNull();

      const { error } = await api
        .from('item_categories')
        .insert({ item_id: item!.id, category_id: second.id });
      expect(error?.code).toBe('PT507');
      expect(error?.message).toBe('an entry belongs to one collection');
    } finally {
      await api
        .from('categories')
        .delete()
        .in(
          'id',
          categories!.map((category) => category.id),
        );
      await api.from('items').delete().eq('id', item!.id);
    }
  });

  test('text past its ceiling is refused, whatever the form would have allowed', async () => {
    const { token } = context();

    const { error } = await apiAs(token)
      .from('items')
      .insert({ title: 'Text probe', description: 'd'.repeat(10_001) });
    expect(error?.code).toBe('23514');

    const { error: tagError } = await apiAs(token)
      .from('items')
      .insert({ title: 'Tag probe', tags: ['short', 't'.repeat(101)] });
    expect(tagError?.code).toBe('23514');
  });

  // Storage refuses a request over about 1 MB, so rows with endless paths would stop the owner deleting the entry, even after the grant ends.
  test('an editor cannot record a photograph whose path is past 300 bytes on the owner’s entry', async () => {
    const { token, otherToken, otherUserId } = context();
    const owner = apiAs(token);
    const { data: category, error: categoryError } = await owner
      .from('categories')
      .insert({ name: `path-length-probe-${crypto.randomUUID()}` })
      .select('id')
      .single();
    if (categoryError) throw categoryError;

    try {
      const itemId = await fileEntry(owner, {
        categoryId: category.id,
        fields: { title: 'Path length probe' },
      });
      await editorShare(token, category.id);
      const prefix = `${otherUserId}/${itemId}/`;
      const recordAsEditor = (paths: {
        path_full: string;
        path_thumb?: string;
      }) =>
        apiAs(otherToken)
          .from('images')
          .insert({ item_id: itemId, ...paths });

      const { error: fullError } = await recordAsEditor({
        path_full: prefix.padEnd(301, 'f'),
      });
      expect(fullError?.code).toBe('23514');
      expect(fullError?.message).toContain('images_paths_length');
      const { error: thumbError } = await recordAsEditor({
        path_full: `${prefix}short.webp`,
        path_thumb: prefix.padEnd(301, 't'),
      });
      expect(thumbError?.code).toBe('23514');
      expect(thumbError?.message).toContain('images_paths_length');

      // The same grant records one at the limit, so only the length was refused.
      const { error: withinError } = await recordAsEditor({
        path_full: prefix.padEnd(300, 'f'),
        path_thumb: prefix.padEnd(300, 't'),
      });
      expect(withinError).toBeNull();
    } finally {
      // Takes the grant with it; its last link gone, the entry goes too, and its photograph's row.
      const { error } = await owner
        .from('categories')
        .delete()
        .eq('id', category.id);
      if (error) throw error;
    }
  });
});
