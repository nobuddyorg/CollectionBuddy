import { MAX_PHOTO_BYTES, photoDataUri } from './photo.ts';
import { Refusal } from './refusal.ts';

export type Language = 'de' | 'en';

export type SuggestionRequest = {
  photo: string;
  /** The collection's id, for Postgres alone. */
  category: string;
  collection: string;
  tags: string[];
  language: Language;
};

const MAX_COLLECTION_LENGTH = 200;
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const MAX_TAGS = 100;
const MAX_TAG_LENGTH = 100;
// Cloudflare counts tokens, at most one a byte: with this, an account's 150 requests stay under the day's free allowance.
const MAX_QUOTED_TAGS_BYTES = 2048;
// The photograph, and room for the longest name, a hundred of the longest tags and the form's own lines.
const MAX_BODY_BYTES = MAX_PHOTO_BYTES + 256 * 1024;

// Characters as Postgres counts them, not UTF-16 units: a name of emoji the database took must pass here too.
const lengthOf = (text: string) => [...text].length;

/** The form in the request's body, read no further than the largest allowed one. */
async function readForm(request: Request): Promise<FormData> {
  if (!request.body) throw new Refusal('bad_request');
  let received = 0;
  const bounded = request.body.pipeThrough(
    new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > MAX_BODY_BYTES) throw new Refusal('photo_too_large');
        controller.enqueue(chunk);
      },
    }),
  );
  const contentType = request.headers.get('content-type') ?? '';
  try {
    return await new Response(bounded, {
      headers: { 'Content-Type': contentType },
    }).formData();
  } catch {
    // formData() may wrap the refusal thrown above in an error of its own.
    throw new Refusal(
      received > MAX_BODY_BYTES ? 'photo_too_large' : 'bad_request',
    );
  }
}

/** Checked for its shape alone: whether the caller may write there is for Postgres to say. */
function readCategory(form: FormData): string {
  const category = form.get('category');
  if (typeof category !== 'string' || !UUID.test(category))
    throw new Refusal('bad_request');
  return category;
}

function readCollection(form: FormData): string {
  const collection = form.get('collection');
  if (
    typeof collection !== 'string' ||
    !collection.trim() ||
    lengthOf(collection) > MAX_COLLECTION_LENGTH
  )
    throw new Refusal('bad_request');
  return collection;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Refusal('bad_request');
  }
}

const isTag = (value: unknown): value is string =>
  typeof value === 'string' && lengthOf(value) <= MAX_TAG_LENGTH;

const quotedBytes = (tags: string[]) =>
  new TextEncoder().encode(JSON.stringify(tags)).length;

/** The most used of `tags`, as many as fit the prompt; the rest is left out rather than refused, so long tags cost nobody their suggestions. */
function mostUsedThatFit(tags: string[]): string[] {
  const firstTooMany = tags.findIndex(
    (_, index) => quotedBytes(tags.slice(0, index + 1)) > MAX_QUOTED_TAGS_BYTES,
  );
  return firstTooMany === -1 ? tags : tags.slice(0, firstTooMany);
}

function readTags(form: FormData): string[] {
  const field = form.get('tags');
  if (typeof field !== 'string') throw new Refusal('bad_request');
  const tags = parseJson(field);
  if (!Array.isArray(tags) || tags.length > MAX_TAGS || !tags.every(isTag))
    throw new Refusal('bad_request');
  return mostUsedThatFit(tags);
}

function readLanguage(form: FormData): Language {
  const language = form.get('language');
  if (language !== 'de' && language !== 'en') throw new Refusal('bad_request');
  return language;
}

async function readPhoto(form: FormData): Promise<string> {
  const photo = form.get('photo');
  if (!(photo instanceof File)) throw new Refusal('bad_request');
  return photoDataUri(new Uint8Array(await photo.arrayBuffer()));
}

/** What the caller asks for, checked; the photograph last, so a malformed form is named as one. */
export async function readSuggestionRequest(
  request: Request,
): Promise<SuggestionRequest> {
  const form = await readForm(request);
  return {
    category: readCategory(form),
    collection: readCollection(form),
    tags: readTags(form),
    language: readLanguage(form),
    photo: await readPhoto(form),
  };
}
