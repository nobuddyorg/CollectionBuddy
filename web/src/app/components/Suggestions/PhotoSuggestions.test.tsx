// @vitest-environment jsdom
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  askForSuggestion,
  type SuggestionOutcome,
} from '../../data/suggestions';
import { stubCoarsePointer } from '../../lib/useCameraCapture.test-support';
import {
  photo,
  suggestion,
  WILHELM,
  EMPTY,
  renderForm,
  turnOnSuggestions,
  turnOnLookup,
  reads,
  readsSuggestion,
  suggestButton,
  fields,
  status,
  chipTexts,
  ask,
  press,
  startAfresh,
} from './PhotoSuggestions.test-support';
import { suggestFromSimilar } from './suggestFromSimilar';

vi.mock('../../data/suggestions', () => ({ askForSuggestion: vi.fn() }));
vi.mock('../../data/suggestionOptIn');
vi.mock('../../data/suggestionsLeft', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/suggestionsLeft')>()),
  readSuggestionsLeft: vi.fn(),
}));
vi.mock('./suggestFromSimilar', () => ({ suggestFromSimilar: vi.fn() }));

beforeEach(startAfresh);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PhotoSuggestions', () => {
  it('offers nothing while suggestions and the lookup are both off', () => {
    renderForm();

    expect(screen.queryByTestId('suggestions')).toBeNull();
  });

  it('takes a photo for the entry, then offers Suggest, and sends nothing by itself', async () => {
    await turnOnSuggestions();
    renderForm({ photos: [] });
    expect(screen.queryByTestId('suggestions-suggest')).toBeNull();
    expect(screen.queryByTestId('suggestions-take-photo')).toBeNull();

    await userEvent.upload(
      screen.getByTestId('suggestions-choose-photo'),
      photo,
    );

    expect(screen.getByTestId('photos')).toHaveTextContent('1');
    expect(suggestButton()).toHaveAccessibleName('AI suggestions');
    // Its control gone, the focus stays in the panel.
    expect(screen.getByTestId('suggestions')).toHaveFocus();
    expect(status()).toBeEmptyDOMElement();
    expect(askForSuggestion).not.toHaveBeenCalled();
  });

  it('offers the camera as well on a touch screen', async () => {
    stubCoarsePointer(true);
    await turnOnSuggestions();
    renderForm({ photos: [] });

    const camera = screen.getByTestId('suggestions-take-photo');
    expect(camera).toHaveAttribute('capture', 'environment');
    await userEvent.upload(camera, photo);

    expect(screen.getByTestId('photos')).toHaveTextContent('1');
  });

  it('drops the photo again', async () => {
    await turnOnSuggestions();
    renderForm();

    await press('Remove photo');

    expect(screen.getByTestId('photos')).toHaveTextContent('0');
    expect(screen.getByTestId('suggestions-choose-photo')).toBeEnabled();
  });

  it('keeps the photo as it is while the entry is saved', async () => {
    await turnOnSuggestions();
    renderForm({ disabled: true });

    expect(screen.getByRole('button', { name: 'Remove photo' })).toBeDisabled();
  });

  it('says before Suggest is pressed what is sent and to whom', async () => {
    await turnOnSuggestions();
    turnOnLookup();
    renderForm();

    expect(
      screen.getByText(/sends the photo, .* and its tags to Cloudflare/),
    ).toBeVisible();
  });

  it('only compares on the device while suggestions are off, and says so', async () => {
    turnOnLookup();
    vi.mocked(suggestFromSimilar).mockResolvedValue(
      suggestion({ tags: ['Silver'] }),
    );
    renderForm();
    expect(screen.getByText(/photo itself stays on this device/)).toBeVisible();
    expect(suggestButton()).toHaveAccessibleName('Suggest');

    await ask();

    expect(await screen.findByTestId('suggestion-tag')).toHaveTextContent(
      'Silver',
    );
    expect(askForSuggestion).not.toHaveBeenCalled();
  });

  it('announces that it works, ignores a second press, and offers what came', async () => {
    await turnOnSuggestions();
    const answer = Promise.withResolvers<SuggestionOutcome>();
    vi.mocked(askForSuggestion).mockReturnValue(answer.promise);
    renderForm();

    await ask();
    expect(status()).toHaveTextContent('Looking at the photo…');
    expect(status()).toHaveRole('status');
    const suggest = suggestButton();
    expect(suggest).toHaveAttribute('aria-disabled', 'true');
    expect(suggest).toHaveFocus();
    await ask();
    expect(askForSuggestion).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        photo,
        collection: 'Coins',
        tags: ['Silver'],
        language: 'en',
      }),
      expect.any(AbortSignal),
    );

    await act(async () =>
      answer.resolve({ kind: 'answered', suggestion: WILHELM }),
    );
    expect(status()).toHaveTextContent('5 suggestions');
    expect(suggest).toHaveAttribute('aria-disabled', 'false');
    expect(chipTexts()).toEqual([
      'Title: Wilhelm II 1913',
      'Place: Berlin',
      'Tag: Silver',
      'Tag: Empire (new)',
      'Text: 5 MARK',
    ]);
    expect(fields()).toEqual(EMPTY);
  });

  it('fills the form chip by chip, keeping the focus in the panel', async () => {
    await turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm({
      fields: {
        title: 'Coin',
        place: 'Bonn',
        tags: ['gift'],
        description: 'From my aunt.',
      },
    });
    await ask();
    expect(
      await screen.findByRole('group', { name: 'Replace title' }),
    ).toBeVisible();
    expect(screen.getByRole('group', { name: 'Replace place' })).toBeVisible();
    expect(status()).toHaveTextContent('5 suggestions');

    await userEvent.click(screen.getByTestId('suggestion-title'));
    expect(fields().title).toBe('Wilhelm II 1913');
    expect(screen.getByTestId('suggestions')).toContainElement(
      document.activeElement as HTMLElement,
    );
    await userEvent.click(screen.getByTestId('suggestion-place'));
    await press(/Silver/);
    await userEvent.click(screen.getByTestId('suggestion-text'));

    expect(fields()).toEqual({
      title: 'Wilhelm II 1913',
      place: 'Berlin',
      tags: ['gift', 'Silver'],
      description: 'From my aunt.\n\n5 MARK',
    });
    expect(status()).toHaveTextContent('1 suggestion – pick it');
    // One left is its own "Use all".
    expect(screen.queryByTestId('suggestions-use-all')).toBeNull();
  });

  it('uses them all at once', async () => {
    await turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm();
    await ask();

    const useAll = await screen.findByTestId('suggestions-use-all');
    expect(useAll).toHaveTextContent(/^Use all$/);
    await userEvent.click(useAll);

    expect(fields()).toEqual({
      title: 'Wilhelm II 1913',
      place: 'Berlin',
      tags: ['Silver', 'Empire'],
      description: '5 MARK',
    });
    expect(chipTexts()).toEqual([]);
    expect(status()).toHaveTextContent('Every suggestion is used.');
  });

  it('offers several names as one choice, best first, and the others to swap to', async () => {
    await turnOnSuggestions();
    readsSuggestion({
      ...WILHELM,
      other_titles: ['Imperial eagle', 'Coin 5 Mark'],
    });
    renderForm();
    await ask();

    const names = () => screen.getByTestId('suggestion-names');
    expect(names()).toHaveAccessibleName('Title – choose one');
    expect(chipTexts().slice(0, 4)).toEqual([
      'Wilhelm II 1913',
      'Imperial eagle',
      '5 Mark',
      'Place: Berlin',
    ]);
    expect(status()).toHaveTextContent('5 suggestions');

    await press(/Imperial eagle/);
    expect(fields().title).toBe('Imperial eagle');
    expect(names()).toHaveAccessibleName('Replace title');
    expect(status()).toHaveTextContent('4 suggestions');

    await userEvent.click(screen.getByTestId('suggestions-use-all'));
    expect(fields().title).toBe('Imperial eagle');
    expect(status()).toHaveTextContent('Every suggestion is used.');
    expect(chipTexts()).toEqual(['Wilhelm II 1913', '5 Mark']);

    await press(/5 Mark/);
    expect(fields().title).toBe('5 Mark');
    expect(chipTexts()).toEqual(['Wilhelm II 1913', 'Imperial eagle']);
    expect(screen.getByTestId('suggestions')).toContainElement(
      document.activeElement as HTMLElement,
    );
  });

  it('takes the best of several names with all the rest', async () => {
    await turnOnSuggestions();
    readsSuggestion({ ...WILHELM, other_titles: ['Imperial eagle'] });
    renderForm();
    await ask();

    await userEvent.click(await screen.findByTestId('suggestions-use-all'));

    expect(fields().title).toBe('Wilhelm II 1913');
    expect(chipTexts()).toEqual(['Imperial eagle']);
    expect(status()).toHaveTextContent('Every suggestion is used.');
  });

  it('does not offer again what was taken and then corrected, until asked again', async () => {
    await turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm();
    await ask();
    await userEvent.click(await screen.findByTestId('suggestions-use-all'));

    await press('Correct by hand');

    expect(fields()).toEqual({
      title: 'Wilhelm II 1914',
      place: 'Potsdam',
      tags: [],
      description: '3 MARK',
    });
    expect(chipTexts()).toEqual([]);
    expect(status()).toHaveTextContent('Every suggestion is used.');

    await ask();
    expect(await screen.findAllByTestId('suggestion-tag')).toHaveLength(2);
    expect(chipTexts()).toHaveLength(5);
  });

  it('replaces neither a title nor a place with all the rest, and says which are left', async () => {
    await turnOnSuggestions();
    readsSuggestion({ ...WILHELM, other_titles: ['Imperial eagle'] });
    const typed = { title: 'Coin', place: 'Bonn', tags: [], description: '' };
    renderForm({ fields: typed });
    await ask();
    expect(await screen.findByTestId('suggestions-use-all')).toHaveTextContent(
      'Add only what is new',
    );

    await userEvent.click(screen.getByTestId('suggestions-use-all'));

    expect(fields()).toEqual({
      ...typed,
      tags: ['Silver', 'Empire'],
      description: '5 MARK',
    });
    expect(status()).toHaveTextContent(
      '2 suggestions that would replace something in the entry.',
    );
    expect(chipTexts()).toEqual([
      'Wilhelm II 1913',
      'Imperial eagle',
      'Berlin',
    ]);

    await userEvent.click(screen.getByTestId('suggestion-place'));
    expect(fields()).toMatchObject({ title: 'Coin', place: 'Berlin' });
    expect(status()).toHaveTextContent('1 suggestion that would replace');
    await press(/Imperial eagle/);
    expect(fields().title).toBe('Imperial eagle');
    expect(status()).toHaveTextContent('Every suggestion is used.');
  });

  it('says that nothing is new when the entry has it all already', async () => {
    await turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm({
      fields: {
        title: 'Wilhelm II 1913',
        place: 'Berlin',
        tags: ['Silver', 'Empire'],
        description: '5 MARK',
      },
    });

    await ask();

    expect(status()).toHaveTextContent('There are no new suggestions');
    expect(chipTexts()).toEqual([]);
  });

  it('counts another name as replacing the entry’s own title, also where that is one suggested', async () => {
    await turnOnSuggestions();
    readsSuggestion({ ...WILHELM, other_titles: ['Imperial eagle'] });
    renderForm({
      fields: {
        title: 'Wilhelm II 1913',
        place: 'Berlin',
        tags: [],
        description: '5 MARK',
      },
    });

    await ask();

    expect(chipTexts()).toEqual([
      'Imperial eagle',
      'Tag: Silver',
      'Tag: Empire (new)',
    ]);
    expect(status()).toHaveTextContent('3 suggestions');
    await press('Add only what is new');
    expect(fields().title).toBe('Wilhelm II 1913');
    expect(status()).toHaveTextContent(
      '1 suggestion that would replace something in the entry.',
    );
    await press(/Imperial eagle/);
    expect(fields().title).toBe('Imperial eagle');
    expect(status()).toHaveTextContent('Every suggestion is used.');
  });

  it('keeps a corrected title and place when the rest is taken at once', async () => {
    await turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm();
    await ask();
    await userEvent.click(await screen.findByTestId('suggestion-title'));
    await userEvent.click(screen.getByTestId('suggestion-place'));
    await press('Correct by hand');

    await userEvent.click(screen.getByTestId('suggestions-use-all'));

    expect(chipTexts()).toEqual([]);
    expect(status()).toHaveTextContent('Every suggestion is used.');
    expect(fields()).toEqual({
      title: 'Wilhelm II 1914',
      place: 'Potsdam',
      tags: ['Silver', 'Empire'],
      description: '3 MARK\n\n5 MARK',
    });
  });

  it('does not offer a removed tag again once another is taken', async () => {
    await turnOnSuggestions();
    readsSuggestion(suggestion({ tags: ['silver', 'Empire', 'gift'] }));
    renderForm();
    await ask();
    await press(/Silver/);
    await press('Correct by hand');

    await press(/Empire/);

    expect(chipTexts()).toEqual(['Tag: gift (new)']);
    expect(fields().tags).toEqual(['Empire']);
  });

  it('says when there is nothing to suggest', async () => {
    await turnOnSuggestions();
    readsSuggestion(suggestion({ tags: ['coin'] }));
    renderForm();

    await ask();

    expect(status()).toHaveTextContent(
      'There are no suggestions for this photo.',
    );
  });

  it.each([
    ['unavailable', /not available right now/],
    ['no_answer', /There was no answer/],
    ['unreadable_photo', /could not be read/],
  ] as const)('says why there is no suggestion: %s', async (failure, text) => {
    await turnOnSuggestions();
    reads({ kind: 'failed', failure });
    renderForm();

    await ask();

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(status()).toBeEmptyDOMElement();
  });

  it('says that it downloads the model, and how far it is, while Suggest waits for that', async () => {
    turnOnLookup();
    vi.mocked(suggestFromSimilar).mockReturnValue(new Promise(() => {}));
    renderForm();
    await ask();
    expect(status()).toHaveTextContent('Looking at the photo');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    const [, { onProgress }] = vi.mocked(suggestFromSimilar).mock.calls[0];

    act(() => onProgress({ loaded: 6, total: 24 }));

    expect(status()).toHaveTextContent('Downloading the model once');
    const bar = screen.getByRole('progressbar', { name: 'Model download' });
    expect(bar).toHaveAttribute('value', '6');
    expect(bar).toHaveAttribute('max', '24');

    act(() => onProgress({ loaded: 24, total: 24 }));

    expect(status()).toHaveTextContent('Looking at the photo');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('shows what similar entries share although the model was not available, similar ones first', async () => {
    await turnOnSuggestions();
    turnOnLookup();
    vi.mocked(suggestFromSimilar).mockResolvedValue(
      suggestion({ place: 'Hamburg' }),
    );
    reads({ kind: 'failed', failure: 'unavailable' });
    renderForm();

    await ask();

    expect(await screen.findByRole('alert')).toHaveTextContent('not available');
    expect(chipTexts()).toEqual(['Place: Hamburg']);
  });

  it('shows what the model read although comparing failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await turnOnSuggestions();
    turnOnLookup();
    vi.mocked(suggestFromSimilar).mockRejectedValue(new Error('no model'));
    readsSuggestion(WILHELM);
    renderForm();

    await ask();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Comparing with your entries did not work.',
    );
    expect(chipTexts()).toHaveLength(5);
  });

  it('abandons the request when the photo is removed', async () => {
    await turnOnSuggestions();
    vi.mocked(askForSuggestion).mockReturnValue(new Promise(() => {}));
    renderForm();
    await ask();
    const [, signal] = vi.mocked(askForSuggestion).mock.calls[0];

    await press('Remove photo');

    expect(signal.aborted).toBe(true);
  });

  it('abandons the request when the form closes', async () => {
    await turnOnSuggestions();
    vi.mocked(askForSuggestion).mockReturnValue(new Promise(() => {}));
    const { unmount } = renderForm();
    await ask();
    const [, signal] = vi.mocked(askForSuggestion).mock.calls[0];

    unmount();

    expect(signal.aborted).toBe(true);
  });
});
