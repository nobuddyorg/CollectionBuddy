import { expect, it } from 'vitest';

import { SUPABASE_ORIGIN } from './supabaseOrigin';

it('is the origin of the configured project, without a path', () => {
  expect(SUPABASE_ORIGIN).toBe('https://example.supabase.co');
});
