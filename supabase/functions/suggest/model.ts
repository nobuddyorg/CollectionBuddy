import { ANSWER_SCHEMA, systemPrompt, userPrompt } from './prompt.ts';
import { Refusal, refusalOfFailedCall } from './refusal.ts';
import type { SuggestionRequest } from './request.ts';
import type { CloudflareSettings } from './settings.ts';

// The one place to change the model; another one also needs its own request body and answer checked.
const MODEL = '@cf/google/gemma-4-26b-a4b-it';
const MAX_OUTPUT_TOKENS = 700;
// Without it, a worn inscription can end in one character repeated until the answer is cut off.
const FREQUENCY_PENALTY = 0.3;
const TIMEOUT_MS = 30_000;

// developers.cloudflare.com/workers-ai/platform/errors: the free allocation of neurons is used up until midnight UTC.
const DAILY_ALLOCATION_USED = 3036;
// A refused token, a wrong account or a retired model: only the owner can mend it, so a retry must not be offered.
const MISCONFIGURED = [401, 403, 404, 410];
// The same behind a 400, which a refused photo is too: a malformed token, as when pasted in part, and a model that does not exist.
const MISCONFIGURED_CODES = [6003, 5007];

type ApiAnswer = {
  success?: boolean;
  errors?: { code?: number }[];
  result?: { choices?: { message?: { content?: unknown } }[] };
};

const requestBody = (asked: SuggestionRequest) => ({
  messages: [
    { role: 'system', content: systemPrompt(asked.language) },
    {
      role: 'user',
      content: [
        { type: 'text', text: userPrompt(asked) },
        { type: 'image_url', image_url: { url: asked.photo } },
      ],
    },
  ],
  response_format: {
    type: 'json_schema',
    json_schema: { name: 'suggestion', strict: true, schema: ANSWER_SCHEMA },
  },
  chat_template_kwargs: { enable_thinking: false },
  temperature: 0,
  frequency_penalty: FREQUENCY_PENALTY,
  max_completion_tokens: MAX_OUTPUT_TOKENS,
});

function refusalOfModel(status: number, body: ApiAnswer | null): Refusal {
  const codes = body?.errors?.map(({ code }) => code) ?? [];
  if (codes.includes(DAILY_ALLOCATION_USED))
    return new Refusal('project_limit');
  if (status === 408) return new Refusal('timeout');
  const misconfigured =
    MISCONFIGURED.includes(status) ||
    MISCONFIGURED_CODES.some((code) => codes.includes(code));
  return new Refusal(misconfigured ? 'not_configured' : 'no_answer');
}

function parseAnswer(text: string): ApiAnswer | null {
  try {
    return JSON.parse(text) as ApiAnswer | null;
  } catch {
    return null;
  }
}

/** The model's raw answer to one question; asked once, since each attempt costs the project's daily allocation. */
export async function askModel(
  asked: SuggestionRequest,
  {
    fetch,
    cloudflare,
  }: { fetch: typeof globalThis.fetch; cloudflare: CloudflareSettings },
): Promise<unknown> {
  const { apiUrl, accountId, token } = cloudflare;
  let response: Response;
  let text: string;
  try {
    response = await fetch(
      `${apiUrl}/accounts/${encodeURIComponent(accountId)}/ai/run/${MODEL}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody(asked)),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    text = await response.text();
  } catch (error) {
    throw refusalOfFailedCall(error);
  }
  const body = parseAnswer(text);
  if (!response.ok || body?.success === false)
    throw refusalOfModel(response.status, body);
  return body?.result?.choices?.[0]?.message?.content;
}
