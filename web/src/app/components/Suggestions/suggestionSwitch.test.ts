// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  optIntoSuggestions,
  optOutOfSuggestions,
  readSuggestionOptIn,
} from '../../data/suggestionOptIn';
import type { ReadResult } from '../../lib/pages';
import { claimUserData, forgetUserData } from '../../userData';
import { STORAGE_OWNER_KEY } from '../../userDataKeys';
import {
  changeSwitch,
  loadSwitch,
  readSwitch,
  subscribeToSwitch,
} from './suggestionSwitch';

vi.mock('../../data/suggestionOptIn');

const OFFLINE = new Error('offline');
const SAVED = { error: null };

const databaseSays = (optedIn: boolean) =>
  vi.mocked(readSuggestionOptIn).mockResolvedValue({
    data: optedIn,
    error: null,
  });
const databaseIsSilent = () =>
  vi.mocked(readSuggestionOptIn).mockResolvedValue({
    data: null,
    error: OFFLINE,
  });
const pendingRead = () => {
  const answer = Promise.withResolvers<ReadResult<boolean>>();
  vi.mocked(readSuggestionOptIn).mockReturnValueOnce(answer.promise);
  return answer;
};
const pendingSave = (save: typeof optIntoSuggestions) => {
  const answer = Promise.withResolvers<{ error: unknown }>();
  vi.mocked(save).mockReturnValueOnce(answer.promise);
  return answer;
};

let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  localStorage.clear();
  claimUserData('uid-1');
  vi.mocked(readSuggestionOptIn).mockReset();
  vi.mocked(optIntoSuggestions).mockReset().mockResolvedValue(SAVED);
  vi.mocked(optOutOfSuggestions).mockReset().mockResolvedValue(SAVED);
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('loadSwitch', () => {
  it.each([
    [true, 'on'],
    [false, 'off'],
  ])('is unknown until the database says %s', async (optedIn, state) => {
    databaseSays(optedIn);
    expect(readSwitch()).toBe('unknown');

    const loading = loadSwitch();
    expect(readSwitch()).toBe('unknown');
    await loading;

    expect(readSwitch()).toBe(state);
    expect(readSuggestionOptIn).toHaveBeenCalledExactlyOnceWith('uid-1');
    expect(log).not.toHaveBeenCalled();
  });

  it('tells whoever shows it, until they stop listening', async () => {
    databaseSays(true);
    const listener = vi.fn();
    const stop = subscribeToSwitch(listener);

    await loadSwitch();
    expect(listener).toHaveBeenCalledOnce();

    stop();
    await loadSwitch();
    expect(listener).toHaveBeenCalledOnce();
  });

  it('is unreadable, never on, after a failed first read, until one works', async () => {
    databaseIsSilent();
    await loadSwitch();
    expect(readSwitch()).toBe('unreadable');
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'reading whether suggestions are on failed',
      OFFLINE,
    );

    databaseSays(true);
    await loadSwitch();

    expect(readSwitch()).toBe('on');
  });

  it('keeps what it knew when a later read fails', async () => {
    databaseSays(true);
    await loadSwitch();
    databaseIsSilent();

    await loadSwitch();

    expect(readSwitch()).toBe('on');
  });

  it('follows a change made on another device', async () => {
    databaseSays(true);
    await loadSwitch();
    databaseSays(false);

    await loadSwitch();

    expect(readSwitch()).toBe('off');
  });

  it('asks nothing while nobody is signed in', async () => {
    forgetUserData();

    await loadSwitch();

    expect(readSuggestionOptIn).not.toHaveBeenCalled();
    expect(readSwitch()).toBe('unknown');
  });

  it('is overruled by a change made while it was read', async () => {
    databaseSays(false);
    await loadSwitch();
    const read = pendingRead();
    const loading = loadSwitch();

    await changeSwitch(true);
    read.resolve({ data: false, error: null });
    await loading;

    expect(readSwitch()).toBe('on');
  });

  it('follows the later of two reads, in whatever order they are answered', async () => {
    const first = pendingRead();
    const loadingFirst = loadSwitch();
    databaseSays(true);
    await loadSwitch();

    first.resolve({ data: false, error: null });
    await loadingFirst;

    expect(readSwitch()).toBe('on');
  });

  it('waits for a change still being saved', async () => {
    databaseSays(false);
    await loadSwitch();
    const save = pendingSave(optIntoSuggestions);
    const changing = changeSwitch(true);

    await loadSwitch();
    expect(readSuggestionOptIn).toHaveBeenCalledOnce();
    save.resolve(SAVED);
    await changing;

    await loadSwitch();
    expect(readSuggestionOptIn).toHaveBeenCalledTimes(2);
  });
});

describe('changeSwitch', () => {
  beforeEach(async () => {
    databaseSays(false);
    await loadSwitch();
  });

  it('shows the change at once and saves it for the account', async () => {
    const listener = vi.fn();
    const stop = subscribeToSwitch(listener);
    const save = pendingSave(optIntoSuggestions);

    const changing = changeSwitch(true);
    expect(readSwitch()).toBe('on');
    expect(listener).toHaveBeenCalledOnce();
    save.resolve(SAVED);

    expect(await changing).toBe(true);
    expect(readSwitch()).toBe('on');
    expect(optIntoSuggestions).toHaveBeenCalledExactlyOnceWith('uid-1');

    expect(await changeSwitch(false)).toBe(true);
    expect(readSwitch()).toBe('off');
    expect(optOutOfSuggestions).toHaveBeenCalledExactlyOnceWith('uid-1');
    stop();
  });

  it('goes back when it cannot be saved, says so, and asks what holds', async () => {
    vi.mocked(optIntoSuggestions).mockResolvedValue({ error: OFFLINE });
    const read = pendingRead();
    const listener = vi.fn();
    const stop = subscribeToSwitch(listener);

    expect(await changeSwitch(true)).toBe(false);

    expect(readSwitch()).toBe('off');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'saving whether suggestions are on failed',
      OFFLINE,
    );
    // The request had arrived, only its answer was lost.
    read.resolve({ data: true, error: null });
    await vi.waitFor(() => expect(readSwitch()).toBe('on'));
    stop();
  });

  it('claims nothing when neither saving nor asking again works', async () => {
    vi.mocked(optIntoSuggestions).mockResolvedValue({ error: OFFLINE });
    databaseIsSilent();

    expect(await changeSwitch(true)).toBe(false);

    await vi.waitFor(() => expect(readSwitch()).toBe('unreadable'));
  });

  it('can be tried again after a failure', async () => {
    vi.mocked(optIntoSuggestions).mockResolvedValueOnce({ error: OFFLINE });
    await changeSwitch(true);

    expect(await changeSwitch(true)).toBe(true);

    expect(readSwitch()).toBe('on');
    expect(optIntoSuggestions).toHaveBeenCalledTimes(2);
  });

  it('saves quick changes one after the other, the last one winning', async () => {
    const save = pendingSave(optIntoSuggestions);
    const first = changeSwitch(true);
    const second = changeSwitch(false);
    expect(readSwitch()).toBe('off');
    expect(optOutOfSuggestions).not.toHaveBeenCalled();

    save.resolve(SAVED);

    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(optOutOfSuggestions).toHaveBeenCalledOnce();
    expect(readSwitch()).toBe('off');
  });

  it('needs no second request when a quick change is taken back in time', async () => {
    const save = pendingSave(optIntoSuggestions);
    const changing = changeSwitch(true);
    void changeSwitch(false);
    void changeSwitch(true);

    save.resolve(SAVED);
    await changing;

    expect(optIntoSuggestions).toHaveBeenCalledOnce();
    expect(optOutOfSuggestions).not.toHaveBeenCalled();
  });

  it('saves nothing while nobody is signed in', async () => {
    forgetUserData();

    expect(await changeSwitch(true)).toBe(false);

    expect(optIntoSuggestions).not.toHaveBeenCalled();
    expect(readSwitch()).toBe('unknown');
  });
});

describe('another account on the same device', () => {
  beforeEach(async () => {
    databaseSays(true);
    await loadSwitch();
  });

  it('starts unknown after a sign-out, whoever shows it told', () => {
    const listener = vi.fn();
    const stop = subscribeToSwitch(listener);

    forgetUserData();
    expect(listener).toHaveBeenCalled();
    claimUserData('uid-2');

    expect(readSwitch()).toBe('unknown');
    stop();
  });

  it('starts unknown when another tab signed it in', () => {
    localStorage.setItem(STORAGE_OWNER_KEY, 'uid-2');

    expect(readSwitch()).toBe('unknown');
  });

  it('is not given an answer meant for the last one', async () => {
    const read = pendingRead();
    const loading = loadSwitch();
    forgetUserData();
    claimUserData('uid-2');

    read.resolve({ data: true, error: null });
    await loading;

    expect(readSwitch()).toBe('unknown');
  });

  it('hears nothing of a change the last one could not save', async () => {
    const save = pendingSave(optOutOfSuggestions);
    const changing = changeSwitch(false);
    forgetUserData();
    claimUserData('uid-2');

    save.resolve({ error: OFFLINE });

    expect(await changing).toBe(true);
    expect(log).not.toHaveBeenCalled();
    expect(readSuggestionOptIn).toHaveBeenCalledOnce();
  });
});
