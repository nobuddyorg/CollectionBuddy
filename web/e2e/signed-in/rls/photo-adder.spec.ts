import { randomUUID } from 'node:crypto';

import { adminApi, BUCKET, fileEntry } from '../collectors';
import { expect, test } from '../test';
import { anonApi, apiAs, probeObject, share, unshare } from './helpers';
import {
  collectionsWithSwitchesOn,
  newCollection,
  newCollectors,
  removeAccounts,
  setSwitch,
  type Account,
} from './suggestionAccounts';

test.describe('a stored photo of a shared collection', () => {
  const blockerForPhoto = async (
    token: string,
    photo: { categoryId: string; photoId: string },
  ) => {
    const { data, error } = await apiAs(token).rpc('photo_suggestion_blocker', {
      cat_id: photo.categoryId,
      image_id: photo.photoId,
    });
    if (error) throw error;
    return data as string | null;
  };

  /** A photo `adder` really uploads; `createdAt` puts it in the place of the one from then, as an edit does. */
  async function addPhoto(adder: Account, itemId: string, createdAt?: string) {
    const path = `${adder.userId}/${itemId}/${randomUUID()}.webp`;
    const { error: uploadError } = await apiAs(adder.token)
      .storage.from(BUCKET)
      .upload(path, probeObject());
    if (uploadError) throw uploadError;
    const { data, error } = await apiAs(adder.token)
      .from('images')
      .insert({ item_id: itemId, path_full: path, created_at: createdAt })
      .select('id, created_at')
      .single<{ id: string; created_at: string }>();
    if (error) throw error;
    return { path, photoId: data.id, createdAt: data.created_at };
  }

  test('may be sent only while whoever added it has suggestions on as well', async () => {
    const { owner, other: editor } = await newCollectors();
    const paths: string[] = [];

    try {
      const categoryId = await newCollection(owner, 'adder-on');
      const elsewhereId = await newCollection(owner, 'adder-elsewhere');
      const itemId = await fileEntry(apiAs(owner.token), {
        categoryId,
        fields: { title: 'Adder probe' },
      });
      const grant = {
        token: owner.token,
        categoryId,
        invitedEmail: editor.email,
      };
      const editorId = await share({ ...grant, role: 'editor' });
      const owners = await addPhoto(owner, itemId);
      const editors = await addPhoto(editor, itemId);
      paths.push(owners.path, editors.path);
      const ownersPhoto = { categoryId, photoId: owners.photoId };
      const editorsPhoto = { categoryId, photoId: editors.photoId };
      await setSwitch(owner, true);

      // The switch itself is the editor's own to read.
      expect(await blockerForPhoto(owner.token, editorsPhoto)).toBe(
        'adder_off',
      );
      expect(await blockerForPhoto(owner.token, ownersPhoto)).toBeNull();
      expect(await blockerForPhoto(editor.token, editorsPhoto)).toBe('off');

      await setSwitch(editor, true);
      expect(await blockerForPhoto(owner.token, editorsPhoto)).toBeNull();
      expect(await blockerForPhoto(editor.token, ownersPhoto)).toBeNull();
      expect(
        await blockerForPhoto(owner.token, {
          ...editorsPhoto,
          categoryId: elsewhereId,
        }),
      ).toBe('no_photo');

      await setSwitch(owner, false);
      expect(await blockerForPhoto(editor.token, editorsPhoto)).toBe(
        'owner_off',
      );

      await unshare(owner.token, editorId);
      expect(await blockerForPhoto(editor.token, ownersPhoto)).toBe(
        'no_access',
      );
      const viewerId = await share({ ...grant, role: 'viewer' });
      expect(await blockerForPhoto(editor.token, ownersPhoto)).toBe(
        'no_access',
      );
      await unshare(owner.token, viewerId);
    } finally {
      await adminApi().storage.from(BUCKET).remove(paths);
      await removeAccounts([owner, editor]);
    }
  });

  test('stays with whoever added it when someone else edits it', async () => {
    const { owner, other: editor } = await newCollectors();
    const paths: string[] = [];

    try {
      const categoryId = await newCollection(owner, 'adder-edited');
      const itemId = await fileEntry(apiAs(owner.token), {
        categoryId,
        fields: { title: 'Edited probe' },
      });
      await share({
        token: owner.token,
        categoryId,
        invitedEmail: editor.email,
        role: 'editor',
      });
      await setSwitch(owner, true);
      const added = await addPhoto(editor, itemId);
      const edited = await addPhoto(owner, itemId, added.createdAt);
      paths.push(added.path, edited.path);
      const { error } = await apiAs(owner.token)
        .from('images')
        .delete()
        .eq('id', added.photoId);
      expect(error).toBeNull();
      const photo = { categoryId, photoId: edited.photoId };

      expect(await blockerForPhoto(owner.token, photo)).toBe('adder_off');
      expect(
        await blockerForPhoto(owner.token, {
          categoryId,
          photoId: added.photoId,
        }),
      ).toBe('no_photo');

      await setSwitch(editor, true);
      expect(await blockerForPhoto(owner.token, photo)).toBeNull();
    } finally {
      await adminApi().storage.from(BUCKET).remove(paths);
      await removeAccounts([owner, editor]);
    }
  });

  test('tells nobody the switch of an account a planted record names', async () => {
    const { owner: victim, other: stranger } = await newCollectors();

    try {
      const [categoryId] = await collectionsWithSwitchesOn(stranger);
      const itemId = await fileEntry(apiAs(stranger.token), {
        categoryId,
        fields: { title: 'Planted probe' },
      });
      const { data, error } = await apiAs(stranger.token)
        .from('images')
        .insert({
          item_id: itemId,
          path_full: `${victim.userId}/${itemId}/planted.webp`,
          added_by: victim.userId,
        })
        .select('id, added_by')
        .single<{ id: string; added_by: string }>();
      if (error) throw error;
      expect(data.added_by).toBe(stranger.userId);
      const planted = { categoryId, photoId: data.id };

      expect(await blockerForPhoto(stranger.token, planted)).toBeNull();
      await setSwitch(victim, true);
      expect(await blockerForPhoto(stranger.token, planted)).toBeNull();
    } finally {
      await removeAccounts([victim, stranger]);
    }
  });

  test('is nothing a visitor who is not signed in can ask about', async () => {
    const { error } = await anonApi().rpc('photo_suggestion_blocker', {
      cat_id: randomUUID(),
      image_id: randomUUID(),
    });

    expect(error).toMatchObject({
      code: '42501',
      message: 'permission denied for function photo_suggestion_blocker',
    });
  });
});
