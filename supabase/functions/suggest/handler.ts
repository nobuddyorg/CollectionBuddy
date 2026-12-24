import { suggestionFrom } from './answer.ts';
import { askModel } from './model.ts';
import { type Caller, countSuggestion, readCaller } from './quota.ts';
import { Refusal, REFUSAL_STATUS } from './refusal.ts';
import { readSuggestionRequest } from './request.ts';
import type { Settings } from './settings.ts';

type Dependencies = { fetch: typeof fetch; settings: Settings };

// The allow-list supabase-js needs (supabase.com/docs/guides/functions/cors); no cookie is ever read, so any origin may ask.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** Input and configuration first, then Postgres, which refuses or counts, then the model: a request that cannot be answered costs nothing. */
async function suggest(request: Request, { fetch, settings }: Dependencies) {
  if (request.method !== 'POST') throw new Refusal('bad_request');
  const caller: Caller = readCaller(request.headers);
  const asked = await readSuggestionRequest(request);
  const { supabaseUrl, cloudflare } = settings;
  if (!cloudflare) throw new Refusal('not_configured');
  await countSuggestion(caller, asked.category, { fetch, supabaseUrl });
  const answer = await askModel(asked, { fetch, cloudflare });
  return suggestionFrom(answer, asked.collection);
}

/** Logs nothing, not even a failure: a photograph or its text must not reach the project's logs. */
export function createHandler(dependencies: Dependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    try {
      const suggestion = await suggest(request, dependencies);
      return Response.json(suggestion, { headers: CORS_HEADERS });
    } catch (error) {
      const code = error instanceof Refusal ? error.code : 'no_answer';
      return Response.json(
        { error: code },
        { status: REFUSAL_STATUS[code], headers: CORS_HEADERS },
      );
    }
  };
}
