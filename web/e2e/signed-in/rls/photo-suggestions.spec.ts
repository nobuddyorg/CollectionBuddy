import { randomUUID } from 'node:crypto';

import { adminApi, BUCKET, fileEntry, freshCollector } from '../collectors';
import { SEED } from '../fixtures';
import { expect, test } from '../test';
import {
  anonApi,
  apiAs,
  expiredWindow,
  probeObject,
  share,
  unshare,
} from './helpers';

const ACCOUNT_LIMIT = 150;

// New accounts each time: a count outlasts a run, and deleting the account is what takes it back.
async function newCollectors() {
  const collector = (role: string) =>
    freshCollector(
      `e2e-suggest-${role}-${randomUUID()}@collectionbuddy.test`,
      SEED.accountDeletion.password,
    );
  return { owner: await collector('owner'), other: await collector('other') };
}

async function removeAccounts(accounts: { userId: string }[]) {
  for (const { userId } of accounts) {
    const { error } = await adminApi().auth.admin.deleteUser(userId);
    if (error) throw error;
  }
}

const takeSuggestion = (token: string, categoryId: string) =>
  apiAs(token).rpc('take_suggestion', { cat_id: categoryId });

type Account = { token: string; userId: string };

async function setSwitch({ token, userId }: Account, on: boolean) {
  const optIns = apiAs(token).from('suggestion_opt_ins');
  const { error } = on
    ? await optIns.insert({ user_id: userId })
    : await optIns.delete().eq('user_id', userId);
  if (error) throw error;
}

async function newCollection({ token }: Account, name: string) {
  const { data, error } = await apiAs(token)
    .from('categories')
    .insert({ name })
    .select('id')
    .single<{ id: string }>();
  if (error) throw error;
  return data.id;
}

/** What stands between `token` and sending a photo: as the app is told beforehand, and as the function is. */
async function blockerFor(token: string, categoryId: string) {
  const { data, error } = await apiAs(token).rpc('suggestion_blocker', {
    cat_id: categoryId,
  });
  if (error) throw error;
  const taken = await takeSuggestion(token, categoryId);
  expect({ status: taken.status, details: taken.error?.details }).toEqual(
    data === null
      ? { status: 204, details: undefined }
      : { status: 403, details: data as string },
  );
  return data as string | null;
}

/** Every count `token` can read, whoever it belongs to. */
async function readableCounts(token: string) {
  const { data, error } = await apiAs(token)
    .from('suggestion_usage')
    .select('user_id, used');
  if (error) throw error;
  return data;
}

/** A collection of each account's own, its switch on. */
async function collectionsWithSwitchesOn(...accounts: Account[]) {
  const ids: string[] = [];
  for (const account of accounts) {
    await setSwitch(account, true);
    ids.push(await newCollection(account, 'suggestions'));
  }
  return ids;
}

test.describe('a photo from a shared collection', () => {
  test('may be sent only while the sender and the owner both have suggestions on', async () => {
    const { owner, other: editor } = await newCollectors();

    try {
      const categoryId = await newCollection(owner, 'both-on');
      await share({
        token: owner.token,
        categoryId,
        invitedEmail: editor.email,
        role: 'editor',
      });
      expect(await blockerFor(owner.token, categoryId)).toBe('off');
      expect(await blockerFor(editor.token, categoryId)).toBe('off');

      await setSwitch(editor, true);
      expect(await blockerFor(editor.token, categoryId)).toBe('owner_off');
      expect(await blockerFor(owner.token, categoryId)).toBe('off');
      expect(await readableCounts(editor.token)).toEqual([]);

      await setSwitch(owner, true);
      expect(await blockerFor(editor.token, categoryId)).toBeNull();
      expect(await blockerFor(owner.token, categoryId)).toBeNull();

      await setSwitch(editor, false);
      expect(await blockerFor(editor.token, categoryId)).toBe('off');
      expect(await blockerFor(owner.token, categoryId)).toBeNull();

      await setSwitch(editor, true);
      await setSwitch(owner, false);
      expect(await blockerFor(editor.token, categoryId)).toBe('owner_off');
      expect(await readableCounts(editor.token)).toEqual([
        { user_id: editor.userId, used: 1 },
      ]);
    } finally {
      await removeAccounts([owner, editor]);
    }
  });

  test('that an editor added goes by the owner’s switch, not by the editor’s', async () => {
    const { owner, other: editor } = await newCollectors();
    let path: string | undefined;

    try {
      const categoryId = await newCollection(owner, 'editor-added');
      const itemId = await fileEntry(apiAs(owner.token), {
        categoryId,
        fields: { title: 'Added by an editor' },
      });
      await share({
        token: owner.token,
        categoryId,
        invitedEmail: editor.email,
        role: 'editor',
      });
      path = `${editor.userId}/${itemId}/${randomUUID()}.webp`;
      const { error: uploadError } = await apiAs(editor.token)
        .storage.from(BUCKET)
        .upload(path, probeObject());
      expect(uploadError).toBeNull();
      const { error: rowError } = await apiAs(editor.token)
        .from('images')
        .insert({ item_id: itemId, path_full: path });
      expect(rowError).toBeNull();

      await setSwitch(owner, true);
      const { error: readError } = await apiAs(owner.token)
        .storage.from(BUCKET)
        .download(path);
      expect(readError).toBeNull();
      expect(await blockerFor(owner.token, categoryId)).toBeNull();

      await setSwitch(owner, false);
      await setSwitch(editor, true);
      expect(await blockerFor(owner.token, categoryId)).toBe('off');
      expect(await blockerFor(editor.token, categoryId)).toBe('owner_off');
    } finally {
      if (path) await adminApi().storage.from(BUCKET).remove([path]);
      await removeAccounts([owner, editor]);
    }
  });

  test('is refused to a viewer, a stranger and a revoked editor, none of whom learns the owner’s switch', async () => {
    const { owner, other } = await newCollectors();

    try {
      const categoryId = await newCollection(owner, 'no-access');
      await setSwitch(other, true);
      const grant = {
        token: owner.token,
        categoryId,
        invitedEmail: other.email,
      };

      for (const ownerOn of [false, true]) {
        if (ownerOn) await setSwitch(owner, true);
        expect(await blockerFor(other.token, categoryId)).toBe('no_access');

        const viewerId = await share({ ...grant, role: 'viewer' });
        expect(await blockerFor(other.token, categoryId)).toBe('no_access');
        await unshare(owner.token, viewerId);

        const expiredId = await share({
          ...grant,
          role: 'editor',
          window: expiredWindow(),
        });
        expect(await blockerFor(other.token, categoryId)).toBe('no_access');
        await unshare(owner.token, expiredId);

        const editorId = await share({ ...grant, role: 'editor' });
        expect(await blockerFor(other.token, categoryId)).toBe(
          ownerOn ? null : 'owner_off',
        );
        await unshare(owner.token, editorId);
        expect(await blockerFor(other.token, categoryId)).toBe('no_access');
      }

      const { error } = await apiAs(owner.token)
        .from('categories')
        .delete()
        .eq('id', categoryId);
      expect(error).toBeNull();
      expect(await blockerFor(owner.token, categoryId)).toBe('no_access');
    } finally {
      await removeAccounts([owner, other]);
    }
  });

  test('is refused to a visitor who is not signed in', async () => {
    const { error } = await anonApi().rpc('suggestion_blocker', {
      cat_id: randomUUID(),
    });

    expect(error).toMatchObject({
      code: '42501',
      message: 'permission denied for function suggestion_blocker',
    });
  });
});

test.describe('the switch for suggestions', () => {
  test('is read, turned on and turned off by its own account alone', async () => {
    const { owner, other } = await newCollectors();
    const optIns = (token: string) => apiAs(token).from('suggestion_opt_ins');
    const readable = async (token: string) => {
      const { data, error } = await optIns(token).select('user_id');
      if (error) throw error;
      return data;
    };

    try {
      const forged = await optIns(other.token).insert({
        user_id: owner.userId,
      });
      expect(forged.error).toMatchObject({
        code: '42501',
        message:
          'new row violates row-level security policy for table "suggestion_opt_ins"',
      });
      expect(await readable(owner.token)).toEqual([]);

      await setSwitch(owner, true);
      expect(await readable(owner.token)).toEqual([{ user_id: owner.userId }]);
      expect(await readable(other.token)).toEqual([]);

      const removed = await optIns(other.token)
        .delete()
        .eq('user_id', owner.userId)
        .select('user_id');
      expect(removed).toMatchObject({ data: [], error: null });
      const taken = await optIns(other.token)
        .update({ user_id: other.userId })
        .eq('user_id', owner.userId);
      expect(taken.error).toMatchObject({
        code: '42501',
        message: 'permission denied for table suggestion_opt_ins',
      });
      expect(await readable(owner.token)).toEqual([{ user_id: owner.userId }]);

      const visitor = await anonApi()
        .from('suggestion_opt_ins')
        .select('user_id');
      expect(visitor.error).toMatchObject({
        code: '42501',
        message: 'permission denied for table suggestion_opt_ins',
      });
    } finally {
      await removeAccounts([owner, other]);
    }
  });
});

test.describe('take_suggestion', () => {
  // The project's 600 stays with pgTAP (110): using it up here would refuse every test beside this one.
  test('counts for the caller alone, answers 429 past its 150, and counts no refused call', async () => {
    const { owner, other } = await newCollectors();

    try {
      const [ownerCategory, otherCategory] = await collectionsWithSwitchesOn(
        owner,
        other,
      );
      expect(
        (await takeSuggestion(owner.token, ownerCategory)).error,
      ).toBeNull();
      expect(await readableCounts(owner.token)).toEqual([
        { user_id: owner.userId, used: 1 },
      ]);
      expect(await readableCounts(other.token)).toEqual([]);

      // Side by side, so none may be lost.
      const rest = await Promise.all(
        Array.from({ length: ACCOUNT_LIMIT - 1 }, () =>
          takeSuggestion(owner.token, ownerCategory),
        ),
      );
      expect(rest.filter(({ error }) => error)).toEqual([]);

      const refused = await takeSuggestion(owner.token, ownerCategory);
      expect(refused.status).toBe(429);
      expect(refused.error).toMatchObject({
        code: 'PT429',
        details: 'account',
        message: 'no suggestions left today for this account',
      });
      expect(await readableCounts(owner.token)).toEqual([
        { user_id: owner.userId, used: ACCOUNT_LIMIT },
      ]);

      expect(
        (await takeSuggestion(other.token, otherCategory)).error,
      ).toBeNull();
      expect(await readableCounts(other.token)).toEqual([
        { user_id: other.userId, used: 1 },
      ]);
    } finally {
      await removeAccounts([owner, other]);
    }
  });

  test('is the only way to change a count, one’s own included', async () => {
    const { owner, other } = await newCollectors();

    try {
      const [ownerCategory] = await collectionsWithSwitchesOn(owner);
      expect(
        (await takeSuggestion(owner.token, ownerCategory)).error,
      ).toBeNull();

      for (const { token, userId } of [owner, other]) {
        const usage = () => apiAs(token).from('suggestion_usage');
        const attempts = [
          await usage().insert({
            user_id: userId,
            used_on: '2020-01-01',
            used: 1,
          }),
          await usage()
            .update({ used_on: '2020-01-01' })
            .eq('user_id', owner.userId),
          await usage().delete().eq('user_id', owner.userId),
        ];
        for (const { error } of attempts) {
          expect(error).toMatchObject({
            code: '42501',
            message: 'permission denied for table suggestion_usage',
          });
        }
      }

      expect(await readableCounts(owner.token)).toEqual([
        { user_id: owner.userId, used: 1 },
      ]);
    } finally {
      await removeAccounts([owner, other]);
    }
  });

  test('a visitor who is not signed in may neither ask nor read a count', async () => {
    const asked = await anonApi().rpc('take_suggestion', {
      cat_id: randomUUID(),
    });
    expect(asked.error).toMatchObject({
      code: '42501',
      message: 'permission denied for function take_suggestion',
    });

    const read = await anonApi().from('suggestion_usage').select('used');
    expect(read.error).toMatchObject({
      code: '42501',
      message: 'permission denied for table suggestion_usage',
    });
  });
});

test.describe('suggestions_left', () => {
  const left = async (token: string) => {
    const { data, error } = await apiAs(token)
      .rpc('suggestions_left')
      .single<{ account_left: number; everyone_left: number }>();
    if (error) throw error;
    return data;
  };

  test('counts down for the caller alone, and never tells another account more than its own rest', async () => {
    const { owner, other } = await newCollectors();

    try {
      const [ownerCategory] = await collectionsWithSwitchesOn(owner);
      expect((await left(owner.token)).account_left).toBe(ACCOUNT_LIMIT);

      expect(
        (await takeSuggestion(owner.token, ownerCategory)).error,
      ).toBeNull();

      const [owners, others] = [
        await left(owner.token),
        await left(other.token),
      ];
      expect(owners.account_left).toBe(ACCOUNT_LIMIT - 1);
      expect(others.account_left).toBe(ACCOUNT_LIMIT);
      // At most, not exactly: tests beside this one take suggestions too.
      expect(owners.everyone_left).toBeLessThanOrEqual(owners.account_left);
      expect(others.everyone_left).toBeLessThanOrEqual(others.account_left);
      expect(Object.keys(others).sort()).toEqual([
        'account_left',
        'everyone_left',
      ]);
    } finally {
      await removeAccounts([owner, other]);
    }
  });

  test('a visitor who is not signed in cannot ask', async () => {
    const { error } = await anonApi().rpc('suggestions_left');

    expect(error).toMatchObject({
      code: '42501',
      message: 'permission denied for function suggestions_left',
    });
  });
});

test.describe('list_category_tags', () => {
  test('shows one collection’s tags, most used first, to its owner and whoever holds a running grant', async () => {
    const { owner, other } = await newCollectors();
    const tagsFor = async (token: string, categoryId: string) => {
      const { data, error } = await apiAs(token).rpc('list_category_tags', {
        cat_id: categoryId,
      });
      if (error) throw error;
      return data;
    };
    const collection = async (name: string, entries: string[][]) => {
      const { data, error } = await apiAs(owner.token)
        .from('categories')
        .insert({ name })
        .select('id')
        .single();
      if (error) throw error;
      for (const tags of entries) {
        await fileEntry(apiAs(owner.token), {
          categoryId: data.id,
          fields: { title: 'Tag probe', tags },
        });
      }
      return data.id as string;
    };

    try {
      const categoryId = await collection('tags-probe', [
        ['silver', 'rome'],
        ['silver', 'antique'],
      ]);
      const elsewhereId = await collection('tags-elsewhere', [['paper']]);
      const tags = [
        { tag: 'silver', uses: 2 },
        { tag: 'antique', uses: 1 },
        { tag: 'rome', uses: 1 },
      ];
      expect(await tagsFor(owner.token, categoryId)).toEqual(tags);
      expect(await tagsFor(other.token, categoryId)).toEqual([]);

      const grant = {
        token: owner.token,
        categoryId,
        invitedEmail: other.email,
      };
      const expiredId = await share({ ...grant, window: expiredWindow() });
      expect(await tagsFor(other.token, categoryId)).toEqual([]);
      await unshare(owner.token, expiredId);

      for (const role of ['viewer', 'editor'] as const) {
        const shareId = await share({ ...grant, role });
        expect(await tagsFor(other.token, categoryId)).toEqual(tags);
        expect(await tagsFor(other.token, elsewhereId)).toEqual([]);
        await unshare(owner.token, shareId);
      }
      expect(await tagsFor(other.token, categoryId)).toEqual([]);
    } finally {
      await removeAccounts([owner, other]);
    }
  });

  test('a visitor who is not signed in cannot ask', async () => {
    const { error } = await anonApi().rpc('list_category_tags', {
      cat_id: randomUUID(),
    });

    expect(error).toMatchObject({
      code: '42501',
      message: 'permission denied for function list_category_tags',
    });
  });
});
