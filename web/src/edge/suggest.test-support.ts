import { vi } from 'vitest';

import { createHandler } from '../../../supabase/functions/suggest/handler.ts';
import { readSettings } from '../../../supabase/functions/suggest/settings.ts';

const ENVIRONMENT = {
  SUPABASE_URL: 'https://project.example',
  CLOUDFLARE_ACCOUNT_ID: 'account-1',
  CLOUDFLARE_AI_TOKEN: 'model-token',
};

export const CATEGORY = '0f8fad5b-d9cb-469f-a165-70867728950e';
export const SESSION = 'Bearer header.payload.signature';
export const FUNCTION_URL = 'https://project.example/functions/v1/suggest';
export const COUNT_URL = 'https://project.example/rest/v1/rpc/take_suggestion';
export const MODEL_URL =
  'https://api.cloudflare.com/client/v4/accounts/account-1/ai/run/@cf/google/gemma-4-26b-a4b-it';

export const WEBP = Uint8Array.from('RIFF\x04\x00\x00\x00WEBPVP8 ', (letter) =>
  letter.charCodeAt(0),
);

/** A model's answer that is sure of everything, changed by `change`. */
export const answerWith = (change: Record<string, unknown> = {}) => ({
  text: { value: '5 MARK / 1913', confidence: 0.95 },
  title: { value: 'Kaiser Wilhelm II. 1913', confidence: 0.9 },
  other_titles: ['Reichsadler'],
  tags: [
    { value: 'Silber', confidence: 0.8 },
    { value: 'Kaiserreich', confidence: 0.7 },
  ],
  place: { value: 'Berlin', confidence: 0.6 },
  ...change,
});

/** Cloudflare's envelope around what the model wrote. */
export const modelReply = (content: unknown) =>
  Response.json({
    success: true,
    errors: [],
    result: { choices: [{ message: { content }, finish_reason: 'stop' }] },
  });

type Reply = () => Response | Promise<Response>;

/** The function with a fake network: `count` answers for the database, `model` for Cloudflare. */
export function suggestFunction({
  count = () => new Response(null, { status: 204 }),
  model = () => modelReply(JSON.stringify(answerWith())),
  environment = {},
}: {
  count?: Reply;
  model?: Reply;
  environment?: Record<string, string | undefined>;
} = {}) {
  const variables: Record<string, string | undefined> = {
    ...ENVIRONMENT,
    ...environment,
  };
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    void init;
    return url.endsWith('/take_suggestion') ? count() : model();
  });
  const handle = createHandler({
    fetch: fetch as unknown as typeof globalThis.fetch,
    settings: readSettings((name) => variables[name]),
  });
  return {
    handle,
    fetch,
    calledUrls: () => fetch.mock.calls.map(([url]) => url),
    /** The JSON body sent to the model. */
    askedOfModel: () => {
      const call = fetch.mock.calls.find(([url]) => url.includes('/ai/run/'));
      if (!call) throw new Error('the model was never asked');
      return JSON.parse(call[1].body as string) as {
        messages: { role: string; content: unknown }[];
        response_format: unknown;
        chat_template_kwargs: unknown;
        temperature: unknown;
        frequency_penalty: unknown;
        max_completion_tokens: unknown;
      };
    },
  };
}

type Fields = Record<string, string | Blob | undefined>;

/** A signed-in person's request; a field set to undefined is left out. */
export function suggestionRequest(
  fields: Fields = {},
  headers: Record<string, string> = { Authorization: SESSION, apikey: 'key-1' },
): Request {
  const form = new FormData();
  const all: Fields = {
    photo: new Blob([WEBP]),
    category: CATEGORY,
    collection: 'Münzen',
    tags: '["Silber"]',
    language: 'de',
    ...fields,
  };
  for (const [name, value] of Object.entries(all))
    if (value !== undefined) form.append(name, value);
  return new Request(FUNCTION_URL, { method: 'POST', body: form, headers });
}
