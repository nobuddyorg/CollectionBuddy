import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ImportCancelledError } from './importCancellation';
import { writeWithRetry } from './writeWithRetry';

const LOST = { error: { code: '', message: 'Failed to fetch' }, status: 0 };
const STORED = { error: null, status: 201 };
const DUPLICATE = { error: { code: '23505' }, status: 409 };

/** A write answering with `answers` in turn. */
function answering(
  ...answers: { error: { code?: string } | null; status: number }[]
) {
  const write = vi.fn();
  for (const answer of answers) write.mockResolvedValueOnce(answer);
  return write;
}

/** The write's outcome, with every wait between attempts passed. */
async function outcomeOf(write: ReturnType<typeof answering>) {
  const outcome = writeWithRetry({ write });
  await vi.runAllTimersAsync();
  return outcome;
}

describe('writeWithRetry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes once when the write succeeds', async () => {
    const write = answering(STORED);

    expect(await outcomeOf(write)).toBeNull();
    expect(write).toHaveBeenCalledOnce();
  });

  it.each([
    ['no response arrived', 0],
    ['the server failed', 503],
    ['too many requests were sent', 429],
  ])('repeats the write when %s', async (_reason, status) => {
    const write = answering({ error: { code: '' }, status }, STORED);

    expect(await outcomeOf(write)).toBeNull();
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('waits 500 ms, then a second, and reports the last error after three attempts', async () => {
    const write = answering(LOST, LOST, LOST);
    const outcome = writeWithRetry({ write });

    await vi.advanceTimersByTimeAsync(499);
    expect(write).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(999);
    expect(write).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenCalledTimes(3);

    await vi.runAllTimersAsync();
    expect(await outcome).toBe(LOST.error);
    expect(write).toHaveBeenCalledTimes(3);
  });

  it('counts a repeat that meets its own row as stored', async () => {
    const write = answering(LOST, DUPLICATE);

    expect(await outcomeOf(write)).toBeNull();
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('reports a duplicate the first attempt meets, which is no row of its own', async () => {
    const write = answering(DUPLICATE);

    expect(await outcomeOf(write)).toBe(DUPLICATE.error);
    expect(write).toHaveBeenCalledOnce();
  });

  it('never repeats a write the database refuses', async () => {
    const refused = { error: { code: '42501' }, status: 403 };
    const write = answering(refused);

    expect(await outcomeOf(write)).toBe(refused.error);
    expect(write).toHaveBeenCalledOnce();
  });

  // 0009_user_quotas.sql raises PT507, which PostgREST serves as HTTP 507.
  it('never repeats a write a quota refuses, though its status reads as a server error', async () => {
    const full = { error: { code: 'PT507' }, status: 507 };
    const write = answering(full);

    expect(await outcomeOf(write)).toBe(full.error);
    expect(write).toHaveBeenCalledOnce();
  });

  it('stops before the next attempt once cancelled', async () => {
    const controller = new AbortController();
    const write = vi.fn(async () => {
      controller.abort();
      return LOST;
    });
    const outcome = writeWithRetry({ write, signal: controller.signal });
    const settled =
      expect(outcome).rejects.toBeInstanceOf(ImportCancelledError);

    await vi.runAllTimersAsync();
    await settled;
    expect(write).toHaveBeenCalledOnce();
  });
});
