import { requireEnv } from './env';

/** Where every catalogue request and photo comes from. */
export const SUPABASE_ORIGIN = new URL(
  requireEnv('NEXT_PUBLIC_SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL),
).origin;
