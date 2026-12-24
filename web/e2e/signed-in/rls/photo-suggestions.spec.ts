import { randomUUID } from 'node:crypto';

import { adminApi, fileEntry, freshCollector } from '../collectors';
import { SEED } from '../fixtures';
import { expect, test } from '../test';
import { anonApi, apiAs, expiredWindow, share, unshare } from './helpers';

const ACCOUNT_LIMIT = 100;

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

const takeSuggestion = (token: string) => apiAs(token).rpc('take_suggestion');

/** Every count `token` can read, whoever it belongs to. */
async function readableCounts(token: string) {
  const { data, error } = await apiAs(token)
    .from('suggestion_usage')
    .select('user_id, used');
  if (error) throw error;
  return data;
}

test.describe('take_suggestion', () => {
  // The project's 600 stays with pgTAP (110): using it up here would refuse every test beside this one.
  test('counts for the caller alone, answers 429 past its hundred, and counts no refused call', async () => {
    const { owner, other } = await newCollectors();

    try {
      expect((await takeSuggestion(owner.token)).error).toBeNull();
      expect(await readableCounts(owner.token)).toEqual([
        { user_id: owner.userId, used: 1 },
      ]);
      expect(await readableCounts(other.token)).toEqual([]);

      // Side by side, so none may be lost.
      const rest = await Promise.all(
        Array.from({ length: ACCOUNT_LIMIT - 1 }, () =>
          takeSuggestion(owner.token),
        ),
      );
      expect(rest.filter(({ error }) => error)).toEqual([]);

      const refused = await takeSuggestion(owner.token);
      expect(refused.status).toBe(429);
      expect(refused.error).toMatchObject({
        code: 'PT429',
        details: 'account',
        message: 'no suggestions left today for this account',
      });
      expect(await readableCounts(owner.token)).toEqual([
        { user_id: owner.userId, used: ACCOUNT_LIMIT },
      ]);

      expect((await takeSuggestion(other.token)).error).toBeNull();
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
      expect((await takeSuggestion(owner.token)).error).toBeNull();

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
    const asked = await anonApi().rpc('take_suggestion');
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
      expect((await left(owner.token)).account_left).toBe(ACCOUNT_LIMIT);

      expect((await takeSuggestion(owner.token)).error).toBeNull();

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
