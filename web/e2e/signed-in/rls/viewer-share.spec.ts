import { expect, test } from '../test';
import { SEED, itemsIn } from '../fixtures';
import {
  apiAs,
  context,
  expiredWindow,
  ownedCategoryId,
  seededEntryId,
  share,
  unshare,
  viewerShare,
} from './helpers';

// Münzen is a read-only fixture for the rest of the suite, so each case issues and revokes its own grant.
test.describe('a category shared with another collector', () => {
  test('an active grant opens the category, its items, and their links -- nothing more', async () => {
    const { token, userId, otherToken } = context();
    const categoryId = await ownedCategoryId({ token, userId, name: 'Münzen' });
    const shareId = await viewerShare(token, categoryId);

    try {
      const { data: seen } = await apiAs(otherToken)
        .from('categories')
        .select('id')
        .eq('id', categoryId);
      expect(seen).toHaveLength(1);

      const { data: items } = await apiAs(otherToken)
        .from('items')
        .select('title')
        .eq('user_id', userId);
      const titles = items!.map((row) => row.title);
      for (const item of itemsIn('Münzen'))
        expect(titles).toContain(item.title);

      const { data: links } = await apiAs(otherToken)
        .from('item_categories')
        .select('item_id')
        .eq('category_id', categoryId);
      expect(links!.length).toBe(itemsIn('Münzen').length);

      // The grant is scoped to this one category, not to the owner as a whole.
      const { data: unshared } = await apiAs(otherToken)
        .from('categories')
        .select('id')
        .eq('user_id', userId)
        .eq('name', 'Briefmarken');
      expect(unshared).toEqual([]);
    } finally {
      await unshare(token, shareId);
    }
  });

  test('the grantee reads its own grant and no one else’s, until it is revoked', async () => {
    const { token, userId, otherToken } = context();
    const categoryId = await ownedCategoryId({ token, userId, name: 'Münzen' });
    const grantsSeen = async (callerToken: string) => {
      const { data, error } = await apiAs(callerToken)
        .from('category_shares')
        .select('id')
        .eq('category_id', categoryId);
      if (error) throw error;
      return data.map((grant) => grant.id);
    };
    const bystanderShareId = await share({
      token,
      categoryId,
      invitedEmail: 'nobody-invited@collectionbuddy.test',
    });

    try {
      expect(await grantsSeen(otherToken)).toEqual([]);

      const shareId = await viewerShare(token, categoryId);
      try {
        expect(await grantsSeen(otherToken)).toEqual([shareId]);
        expect(await grantsSeen(token)).toEqual(
          expect.arrayContaining([shareId, bystanderShareId]),
        );
      } finally {
        await unshare(token, shareId);
      }
      expect(await grantsSeen(otherToken)).toEqual([]);
    } finally {
      await unshare(token, bystanderShareId);
    }
  });

  test('an expired grant is refused, exactly like no grant at all', async () => {
    const { token, userId, otherToken } = context();
    const categoryId = await ownedCategoryId({ token, userId, name: 'Münzen' });
    const shareId = await share({
      token,
      categoryId,
      invitedEmail: SEED.other.email,
      window: expiredWindow(),
    });

    try {
      const { data: seen } = await apiAs(otherToken)
        .from('categories')
        .select('id')
        .eq('id', categoryId);
      expect(seen).toEqual([]);
    } finally {
      await unshare(token, shareId);
    }
  });

  // Expiry and scope are checked on every table the grant reaches, not only on categories.
  test('an expired grant opens no entry, link or map place either', async () => {
    const { token, userId, otherToken } = context();
    const categoryId = await ownedCategoryId({ token, userId, name: 'Münzen' });
    const shareId = await share({
      token,
      categoryId,
      invitedEmail: SEED.other.email,
      window: expiredWindow(),
    });

    try {
      const other = apiAs(otherToken);
      const { data: items } = await other
        .from('items')
        .select('id')
        .eq('user_id', userId)
        .eq('title', itemsIn('Münzen')[0].title);
      expect(items).toEqual([]);

      const { data: links } = await other
        .from('item_categories')
        .select('item_id')
        .eq('category_id', categoryId);
      expect(links).toEqual([]);

      const { data: places, error } = await other.rpc('list_category_places', {
        cat_id: categoryId,
      });
      expect(error).toBeNull();
      expect(places).toEqual([]);
    } finally {
      await unshare(token, shareId);
    }
  });

  test('a grant opens nothing filed only in the owner’s other category', async () => {
    const { token, userId, otherToken } = context();
    const categoryId = await ownedCategoryId({ token, userId, name: 'Münzen' });
    const siblingId = await ownedCategoryId({
      token,
      userId,
      name: 'Briefmarken',
    });
    const [sibling] = itemsIn('Briefmarken');
    const shareId = await viewerShare(token, categoryId);

    try {
      const other = apiAs(otherToken);
      // The grant itself is live: the shared category's map opens.
      const { data: sharedPlaces } = await other.rpc('list_category_places', {
        cat_id: categoryId,
      });
      expect(
        sharedPlaces!.map((row: { place: string }) => row.place),
      ).toContain(itemsIn('Münzen').find((item) => item.place)!.place);

      const { data: items } = await other
        .from('items')
        .select('id')
        .eq('user_id', userId)
        .eq('title', sibling.title);
      expect(items).toEqual([]);

      const { data: links } = await other
        .from('item_categories')
        .select('item_id')
        .eq('category_id', siblingId);
      expect(links).toEqual([]);

      const { data: places } = await other.rpc('list_category_places', {
        cat_id: siblingId,
      });
      expect(places).toEqual([]);

      const { data: found } = await other.rpc('search_category_entries', {
        cat_id: siblingId,
        like_pattern: `%${sibling.title}%`,
        page_from: 0,
        page_to: 9,
      });
      expect(found).toEqual([]);
    } finally {
      await unshare(token, shareId);
    }
  });

  test('a grant addressed to someone else does not open the category to a bystander', async () => {
    const { token, userId, otherToken } = context();
    const categoryId = await ownedCategoryId({ token, userId, name: 'Münzen' });
    const shareId = await share({
      token,
      categoryId,
      invitedEmail: 'nobody-invited@collectionbuddy.test',
    });

    try {
      const { data: seen } = await apiAs(otherToken)
        .from('categories')
        .select('id')
        .eq('id', categoryId);
      expect(seen).toEqual([]);
    } finally {
      await unshare(token, shareId);
    }
  });

  // Both sides normalise with lower(btrim(...)); disagreeing would silently deny the grantee.
  test('an invitation typed with odd case and stray spaces still opens the collection', async () => {
    const { token, userId, otherToken } = context();
    const categoryId = await ownedCategoryId({ token, userId, name: 'Münzen' });
    const shareId = await share({
      token,
      categoryId,
      invitedEmail: `  ${SEED.other.email.toUpperCase()}  `,
    });

    try {
      // Stored normalized, not as typed.
      const { data: stored } = await apiAs(token)
        .from('category_shares')
        .select('invited_email')
        .eq('id', shareId)
        .single();
      expect(stored!.invited_email).toBe(SEED.other.email);

      // And the grantee's own, ordinary token matches it.
      const { data: seen } = await apiAs(otherToken)
        .from('categories')
        .select('id')
        .eq('id', categoryId);
      expect(seen).toHaveLength(1);
    } finally {
      await unshare(token, shareId);
    }
  });

  // Asserted directly, not inferred from a missing write policy; editor-share.spec.ts covers the wider grant.
  test('a viewer grant does not extend to writing', async () => {
    const { token, userId, otherToken } = context();
    const categoryId = await ownedCategoryId({ token, userId, name: 'Münzen' });
    const shareId = await viewerShare(token, categoryId);

    try {
      const { data: renamed } = await apiAs(otherToken)
        .from('categories')
        .update({ name: 'taken over' })
        .eq('id', categoryId)
        .select('id');
      expect(renamed).toEqual([]);

      // By a seeded Münzen title: an unordered pick could land where another spec holds an editor grant.
      const itemId = await seededEntryId({
        token: otherToken,
        ownerId: userId,
        title: itemsIn('Münzen')[0].title,
      });
      const { data: updated } = await apiAs(otherToken)
        .from('items')
        .update({ title: 'taken over' })
        .eq('id', itemId)
        .select('id');
      expect(updated).toEqual([]);

      const { data: after } = await apiAs(token)
        .from('categories')
        .select('name')
        .eq('id', categoryId)
        .single();
      expect(after!.name).toBe('Münzen');
    } finally {
      await unshare(token, shareId);
    }
  });

  // A fresh entry, so the one-collection quota cannot refuse it first: only tg_item_categories_enforce's write check is left.
  test('a viewer cannot file an entry of its own into the collection', async () => {
    const { token, userId, otherToken } = context();
    const categoryId = await ownedCategoryId({ token, userId, name: 'Münzen' });
    const viewer = apiAs(otherToken);
    const { data: mine, error: insertError } = await viewer
      .from('items')
      .insert({ title: 'rls-viewer-filing-probe' })
      .select('id')
      .single();
    expect(insertError).toBeNull();
    const shareId = await viewerShare(token, categoryId);

    try {
      const { error } = await viewer
        .from('item_categories')
        .insert({ item_id: mine!.id, category_id: categoryId });
      expect(error?.message).toBe('cross-tenant assignment is not allowed');

      // Its own entry, so readable to it: no link means the insert was refused, not hidden.
      const { data: after } = await viewer
        .from('items')
        .select('item_categories(category_id)')
        .eq('id', mine!.id)
        .single();
      expect(after!.item_categories).toEqual([]);
    } finally {
      await unshare(token, shareId);
      await viewer.from('items').delete().eq('id', mine!.id);
    }
  });
});
