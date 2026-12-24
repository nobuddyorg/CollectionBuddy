import { Refusal, refusalOfFailedCall } from './refusal.ts';

export type Caller = { authorization: string; apikey: string };

const COUNT_TIMEOUT_MS = 10_000;

// `verify_jwt` also lets a request through that carries only the public key, which is no JWT.
const SESSION = /^Bearer [^\s.]+\.[^\s.]+\.[^\s.]+$/i;

/** The caller's own headers; whether the session is genuine is for Postgres to say. */
export function readCaller(headers: Headers): Caller {
  const authorization = headers.get('authorization') ?? '';
  if (!SESSION.test(authorization)) throw new Refusal('signed_out');
  return { authorization, apikey: headers.get('apikey') ?? '' };
}

async function limitReached(response: Response): Promise<Refusal> {
  const body = (await response.json()) as { details?: unknown };
  return new Refusal(
    body.details === 'account' ? 'account_limit' : 'project_limit',
  );
}

/** Takes one suggestion from the caller's day as the caller, or refuses; only a success lets the model be asked. */
export async function countSuggestion(
  caller: Caller,
  {
    fetch,
    supabaseUrl,
  }: { fetch: typeof globalThis.fetch; supabaseUrl: string },
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/rest/v1/rpc/take_suggestion`, {
      method: 'POST',
      headers: { ...caller, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(COUNT_TIMEOUT_MS),
    });
  } catch (error) {
    throw refusalOfFailedCall(error);
  }
  if (response.ok) return;
  if (response.status === 401) throw new Refusal('signed_out');
  if (response.status === 429) throw await limitReached(response);
  throw new Refusal('no_answer');
}
