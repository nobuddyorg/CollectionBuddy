import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { adminApi, freshCollector } from './collectors';
import { SEED } from './fixtures';
import { PHOTO } from './helpers';
import { expect, test } from './test';

const ANON_KEY = process.env.E2E_SUPABASE_ANON_KEY!;

/** A complete, valid request to the function, as the stack's own gateway receives it. */
function askForSuggestion(headers: Record<string, string>) {
  const body = new FormData();
  body.append('photo', new Blob([readFileSync(PHOTO)], { type: 'image/png' }));
  body.append('category', randomUUID());
  body.append('collection', 'Münzen');
  body.append('tags', '["Silber"]');
  body.append('language', 'de');
  return fetch(`${process.env.E2E_SUPABASE_URL}/functions/v1/suggest`, {
    method: 'POST',
    headers,
    body,
  });
}

// The stack has no Cloudflare settings (supabase/functions/.env), so no answer here can cost anything; the rest is web/src/edge/.
test.describe('the suggest function', () => {
  test('refuses whoever is not signed in', async () => {
    expect((await askForSuggestion({})).status).toBe(401);

    const withPublicKey = await askForSuggestion({ apikey: ANON_KEY });
    expect(withPublicKey.status).toBe(401);
    expect(await withPublicKey.json()).toEqual({ error: 'signed_out' });
  });

  test('says it is not configured, readable from any page, and counts nothing', async () => {
    const { client, token, userId } = await freshCollector(
      `e2e-suggest-function-${randomUUID()}@collectionbuddy.test`,
      SEED.accountDeletion.password,
    );

    try {
      const response = await askForSuggestion({
        apikey: ANON_KEY,
        Authorization: `Bearer ${token}`,
      });

      expect(await response.json()).toEqual({ error: 'not_configured' });
      expect(response.status).toBe(503);
      expect(response.headers.get('access-control-allow-origin')).toBe('*');
      const { data, error } = await client
        .from('suggestion_usage')
        .select('used');
      expect(error).toBeNull();
      expect(data).toEqual([]);
    } finally {
      const { error } = await adminApi().auth.admin.deleteUser(userId);
      if (error) throw error;
    }
  });
});
