import { describe, expect, it } from 'vitest';

import { errorText } from './errorText';

describe('errorText', () => {
  it('names an Error and says its message', () => {
    expect(errorText(new TypeError('Load failed'))).toBe(
      'TypeError: Load failed',
    );
  });

  it('adds the codes a Supabase error carries, in a fixed order', () => {
    const error = Object.assign(
      new Error('new row violates row-level security'),
      {
        name: 'PostgrestError',
        hint: 'check the policy',
        details: 'Failing row',
        code: '42501',
        status: 403,
        statusCode: '403',
      },
    );

    expect(errorText(error)).toBe(
      'PostgrestError: new row violates row-level security (code 42501, statusCode 403, status 403, details Failing row, hint check the policy)',
    );
  });

  it('reads a plain object that only has a message, like a raw API error', () => {
    expect(errorText({ message: 'JWT expired', code: 'PGRST301' })).toBe(
      'JWT expired (code PGRST301)',
    );
  });

  it('shows an object with no message as its JSON', () => {
    expect(errorText({ reason: 'gone' })).toBe('{"reason":"gone"}');
  });

  it('leaves out an empty name and fields that are neither text nor number', () => {
    const error = Object.assign(new Error('boom'), {
      name: '',
      code: null,
      details: { nested: true },
    });

    expect(errorText(error)).toBe('boom');
  });

  it('follows the chain of causes', () => {
    const error = new Error('The batch could not be stored', {
      cause: new Error('Failed to fetch', { cause: 'offline' }),
    });

    expect(errorText(error)).toBe(
      'Error: The batch could not be stored ← Error: Failed to fetch ← offline',
    );
  });

  it('says what a thrown non-object was', () => {
    expect(errorText('aborted')).toBe('aborted');
    expect(errorText(undefined)).toBe('undefined');
    expect(errorText(null)).toBe('null');
  });
});
