// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { downloadImageObject } from '../../data/images';
import {
  ask,
  chipTexts,
  EMPTY,
  fields,
  press,
  readsSuggestion,
  renderForm,
  startAfresh,
  status,
  suggestion,
  turnOnLookup,
  turnOnSuggestions,
  WILHELM,
} from './PhotoSuggestions.test-support';
import { suggestFromSimilar } from './suggestFromSimilar';
import type { StoredPhoto } from './types';

vi.mock('../../data/images', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/images')>()),
  downloadImageObject: vi.fn(),
}));
vi.mock('../../data/suggestions', () => ({ askForSuggestion: vi.fn() }));
vi.mock('../../data/suggestionOptIn');
vi.mock('../../data/suggestionsLeft', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/suggestionsLeft')>()),
  readSuggestionsLeft: vi.fn(),
}));
vi.mock('./suggestFromSimilar', () => ({ suggestFromSimilar: vi.fn() }));

const COIN = { ...EMPTY, title: 'Coin', place: 'Bonn' };
const stored = (id: string): StoredPhoto => ({ id, pathFull: `u/1/${id}` });

const titles = () => screen.getByTestId('suggestion-names');
const places = () => screen.getByTestId('suggestion-places');
const names = (box: HTMLElement) =>
  within(box)
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label'));

beforeEach(async () => {
  startAfresh();
  vi.mocked(downloadImageObject).mockResolvedValue({
    data: new Blob(['coin']),
    error: null,
  });
  await turnOnSuggestions();
  readsSuggestion({ ...WILHELM, other_titles: ['Imperial eagle'] });
});

describe('PhotoSuggestions replacing a title or a place', () => {
  it('shows what the form has now over what would replace it, apart from what only adds', async () => {
    renderForm({ fields: COIN });
    await ask();

    expect(titles()).toHaveAccessibleDescription('Now: Coin');
    expect(names(titles())).toEqual([
      'Replace title: Wilhelm II 1913',
      'Replace title: Imperial eagle',
    ]);
    expect(places()).toHaveAccessibleDescription('Now: Bonn');
    expect(names(places())).toEqual(['Replace place: Berlin']);
    expect(names(screen.getByRole('group', { name: 'Add' }))).toEqual([
      'Add: Tag: Silver',
      'Add: Tag: Empire (new)',
      'Add: Text: 5 MARK',
    ]);

    await press('Correct by hand');

    expect(titles()).toHaveAccessibleDescription('Now: Wilhelm II 1914');
    expect(places()).toHaveAccessibleDescription('Now: Potsdam');
  });

  it('says that the form has the suggested title and place, and offers no text that repeats the title', async () => {
    readsSuggestion({ ...WILHELM, text: 'Wilhelm II / 1913' });
    renderForm({
      fields: { ...EMPTY, title: 'Wilhelm II 1913', place: 'Berlin' },
    });
    await ask();

    expect(status()).toHaveTextContent(
      'The entry already has the suggested title.',
    );
    expect(status()).toHaveTextContent(
      'The entry already has the suggested place.',
    );
    expect(names(screen.getByRole('group', { name: 'Add' }))).toEqual([
      'Add: Tag: Silver',
      'Add: Tag: Empire (new)',
    ]);
  });

  it('adds to an empty field, with several titles as one choice', async () => {
    renderForm();
    await ask();

    expect(titles()).toHaveAccessibleName('Title – choose one');
    expect(titles()).toHaveAccessibleDescription('');
    expect(names(titles())).toEqual([
      'Add: Title: Wilhelm II 1913',
      'Add: Title: Imperial eagle',
    ]);
    expect(screen.queryByTestId('suggestion-places')).toBeNull();
    expect(names(screen.getByTestId('suggestions-add'))[0]).toBe(
      'Add: Place: Berlin',
    );
    expect(screen.queryByTestId('suggestion-now')).toBeNull();
  });

  it('leads back to the replaced title and place, without counting that as a suggestion', async () => {
    renderForm({ fields: COIN });
    await ask();
    expect(status()).toHaveTextContent('5 suggestions');

    await press('Replace title: Imperial eagle');
    await press('Replace place: Berlin');

    expect(status()).toHaveTextContent('3 suggestions');
    expect(names(titles())).toEqual([
      'Replace title: Wilhelm II 1913',
      'Replace title: Coin (as before)',
    ]);
    expect(names(places())).toEqual(['Replace place: Bonn (as before)']);

    await press('Replace title: Coin (as before)');
    await press('Replace place: Bonn (as before)');

    expect(fields()).toEqual(COIN);
    expect(status()).toHaveTextContent('5 suggestions');
    expect(names(titles())).toEqual([
      'Replace title: Wilhelm II 1913',
      'Replace title: Imperial eagle',
    ]);
    expect(names(places())).toEqual(['Replace place: Berlin']);
  });

  it('leads back to a title typed over a suggestion rather than to the one before that', async () => {
    renderForm({ fields: COIN });
    await ask();
    await press('Replace title: Wilhelm II 1913');
    await press('Correct by hand');

    await press('Replace title: Imperial eagle');

    expect(names(titles())).toEqual([
      'Replace title: Wilhelm II 1913',
      'Replace title: Wilhelm II 1914 (as before)',
    ]);
  });

  it('keeps the way back when it asks again and when another photo is chosen', async () => {
    renderForm({ fields: COIN, stored: [stored('front'), stored('back')] });
    await ask();
    await press('Replace title: Wilhelm II 1913');
    const goBack = 'Replace title: Coin (as before)';

    await ask();
    expect(names(titles())).toEqual(['Replace title: Imperial eagle', goBack]);

    await userEvent.click(screen.getByRole('radio', { name: 'Photo 2 of 2' }));
    expect(status()).toBeEmptyDOMElement();
    expect(chipTexts()).toEqual([]);
    expect(names(titles())).toEqual([goBack]);
    await ask();
    await press('Replace title: Imperial eagle');
    await press(goBack);

    expect(fields().title).toBe('Coin');
  });

  it('fills an empty place but replaces no title when only what is new is added', async () => {
    renderForm({ fields: { ...COIN, place: '' } });
    await ask();
    const useAll = () => screen.getByTestId('suggestions-use-all');
    expect(useAll()).toHaveTextContent('Add only what is new');

    await userEvent.click(useAll());

    expect(fields()).toMatchObject({ title: 'Coin', place: 'Berlin' });
    expect(status()).toHaveTextContent('1 suggestion that would replace');
  });

  it('offers several places for an empty field as one choice, and the rest to swap to', async () => {
    turnOnLookup();
    vi.mocked(suggestFromSimilar).mockResolvedValue(
      suggestion({ place: 'Potsdam' }),
    );
    readsSuggestion(suggestion({ place: 'Berlin' }));
    renderForm();
    await ask();

    expect(await screen.findByTestId('suggestion-places')).toHaveAccessibleName(
      'Place – choose one',
    );
    expect(names(places())).toEqual([
      'Add: Place: Potsdam',
      'Add: Place: Berlin',
    ]);
    expect(status()).toHaveTextContent('1 suggestion');

    await press('Add: Place: Potsdam');

    expect(places()).toHaveAccessibleDescription('Now: Potsdam');
    expect(names(places())).toEqual(['Replace place: Berlin']);
    await press('Replace place: Berlin');
    expect(fields().place).toBe('Berlin');
  });
});
