// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { downloadImageObject } from '../../data/images';
import { readSuggestionPermission } from '../../data/suggestionOptIn';
import { askForSuggestion } from '../../data/suggestions';
import { readSuggestionsLeft } from '../../data/suggestionsLeft';
import {
  answers,
  ask,
  chipTexts,
  formTree,
  leaves,
  readsSuggestion,
  renderForm,
  startAfresh,
  status,
  suggestButton,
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

const stored = (id: string): StoredPhoto => ({
  id,
  pathFull: `u/1/${id}.webp`,
  urlFull: `https://photos.test/${id}.webp`,
  urlThumb: `https://photos.test/${id}-small.webp`,
});
const FRONT = stored('front');
const BACK = stored('back');

const choice = (name: string) => screen.getByRole('radio', { name });
const downloaded = () =>
  vi.mocked(downloadImageObject).mock.calls.map(([path]) => path);

beforeEach(() => {
  startAfresh();
  vi.mocked(downloadImageObject)
    .mockReset()
    .mockImplementation(
      (path) =>
        Promise.resolve({
          data: new Blob([path], { type: 'image/webp' }),
          error: null,
        }) as never,
    );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PhotoSuggestions for an entry being edited', () => {
  it('offers nothing without a photo, nor while both settings are off', async () => {
    const { unmount } = renderForm({ stored: [FRONT] });
    expect(screen.queryByTestId('suggestions')).toBeNull();
    unmount();

    await turnOnSuggestions();
    renderForm({ stored: [] });

    expect(screen.queryByTestId('suggestions')).toBeNull();
  });

  it('shows the photo that is read, reads it only when pressed, and offers no way to remove it', async () => {
    await turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm({ stored: [FRONT] });
    const shown = screen.getByTestId('suggestions-stored-photo');
    expect(shown).toHaveRole('img');
    expect(shown).toHaveAccessibleName("This entry's photo");
    expect(shown.querySelector('img')).toHaveAttribute('src', FRONT.urlThumb);
    expect(screen.queryByTestId('suggestions-remove-photo')).toBeNull();
    expect(screen.queryByTestId('suggestions-choose-photo')).toBeNull();
    expect(suggestButton()).toHaveAccessibleName('AI suggestions');
    expect(downloaded()).toEqual([]);

    await ask();

    expect(downloaded()).toEqual([FRONT.pathFull]);
    expect(await screen.findByTestId('suggestion-title')).toBeVisible();
    const [{ photo }] = vi.mocked(askForSuggestion).mock.calls[0];
    expect(await photo.text()).toBe(FRONT.pathFull);
  });

  it('reads the cover unless another photo is chosen, whose choice starts afresh', async () => {
    await turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm({ stored: [FRONT, BACK] });
    expect(
      screen.getByRole('group', { name: 'Which photo should be looked at?' }),
    ).toBeVisible();
    expect(choice('Photo 1 of 2')).toBeChecked();
    await ask();
    expect(await screen.findByTestId('suggestion-title')).toBeVisible();

    await userEvent.click(choice('Photo 2 of 2'));

    expect(choice('Photo 2 of 2')).toBeChecked();
    expect(choice('Photo 1 of 2')).not.toBeChecked();
    expect(chipTexts()).toEqual([]);
    expect(status()).toBeEmptyDOMElement();
    expect(downloaded()).toEqual([FRONT.pathFull]);
    await ask();
    expect(downloaded()).toEqual([FRONT.pathFull, BACK.pathFull]);
  });

  it('goes back to the cover when the chosen photo is deleted, and leaves with the last one', async () => {
    await turnOnSuggestions();
    const { rerender } = renderForm({ stored: [FRONT, BACK] });
    await userEvent.click(choice('Photo 2 of 2'));

    rerender(formTree({ stored: [FRONT] }));
    await ask();
    expect(downloaded()).toEqual([FRONT.pathFull]);

    rerender(formTree({ stored: [] }));
    expect(screen.queryByTestId('suggestions')).toBeNull();
  });

  it('counts again and asks the owner’s setting again when another photo is chosen while one is read', async () => {
    await turnOnSuggestions();
    vi.mocked(askForSuggestion).mockReturnValue(new Promise(() => {}));
    renderForm({ stored: [FRONT, BACK] });
    await ask();
    const [, signal] = vi.mocked(askForSuggestion).mock.calls[0];
    // The abandoned request had counted, and was the last.
    leaves({ account: 0, everyone: 412 });
    vi.mocked(readSuggestionPermission).mockClear();

    await userEvent.click(choice('Photo 2 of 2'));

    expect(signal.aborted).toBe(true);
    expect(await screen.findByTestId('suggestions-spent')).toBeVisible();
    expect(suggestButton()).toHaveAccessibleName('Suggest');
    expect(readSuggestionPermission).toHaveBeenCalledOnce();
  });

  it('sends no photo whose adder has suggestions off, says why, and goes on with another one', async () => {
    await turnOnSuggestions();
    turnOnLookup();
    vi.mocked(suggestFromSimilar).mockResolvedValue(
      suggestion({ tags: ['Silver'] }),
    );
    readsSuggestion(WILHELM);
    vi.mocked(readSuggestionPermission).mockImplementation(({ photoId }) =>
      Promise.resolve({
        data: photoId === FRONT.id ? 'adder_off' : 'allowed',
        error: null,
      }),
    );
    renderForm({ stored: [FRONT, BACK] });
    expect(await screen.findByTestId('suggestions-blocked')).toHaveTextContent(
      /^This photo is not sent to the AISomeone else added it and has not turned on "AI suggestions from photos"\.Suggest still compares/,
    );
    expect(suggestButton()).toHaveAccessibleName('Suggest');

    await ask();
    expect(await screen.findByTestId('suggestion-tag')).toBeVisible();
    expect(askForSuggestion).not.toHaveBeenCalled();

    await userEvent.click(choice('Photo 2 of 2'));
    expect(screen.queryByTestId('suggestions-blocked')).toBeNull();
    await ask();
    expect(await screen.findByTestId('suggestion-title')).toBeVisible();
    const [{ photo }] = vi.mocked(askForSuggestion).mock.calls[0];
    expect(await photo.text()).toBe(BACK.pathFull);
  });

  it('says that a photo is gone, and that saving still works, rather than that the collection is', async () => {
    await turnOnSuggestions();
    turnOnLookup();
    answers(readSuggestionPermission, 'no_photo');
    renderForm({ stored: [FRONT] });

    // Nothing is said about comparing on this device, which cannot read it either.
    expect(await screen.findByTestId('suggestions-blocked')).toHaveTextContent(
      /^This photo is no longer here.*reload the page to see how things are now\.You can fill in the entry yourself/,
    );
  });

  it('asks about the chosen photo right before sending it, as its adder may have changed their mind', async () => {
    await turnOnSuggestions();
    renderForm({ stored: [FRONT] });
    await screen.findByText(/87 of 150/);
    expect(readSuggestionPermission).toHaveBeenCalledExactlyOnceWith({
      categoryId: 'coins',
      photoId: FRONT.id,
    });
    answers(readSuggestionPermission, 'adder_off');

    await ask();

    expect(await screen.findByTestId('suggestions-blocked')).toBeVisible();
    expect(readSuggestionPermission).toHaveBeenCalledTimes(2);
    expect(askForSuggestion).not.toHaveBeenCalled();
  });

  it('asks for no count when another photo is chosen while only the lookup is on', async () => {
    turnOnLookup();
    renderForm({ stored: [FRONT, BACK] });

    await userEvent.click(choice('Photo 2 of 2'));

    expect(choice('Photo 2 of 2')).toBeChecked();
    expect(readSuggestionsLeft).not.toHaveBeenCalled();
    expect(readSuggestionPermission).not.toHaveBeenCalled();
  });

  it('shows the full photo where there is no thumbnail, and its number until its URL is signed', async () => {
    await turnOnSuggestions();
    renderForm({
      stored: [
        { ...FRONT, urlThumb: undefined },
        { id: 'late', pathFull: 'u/1/late.webp' },
      ],
    });

    const [front, late] = [choice('Photo 1 of 2'), choice('Photo 2 of 2')];
    expect(front.closest('label')?.querySelector('img')).toHaveAttribute(
      'src',
      FRONT.urlFull,
    );
    expect(late.closest('label')?.querySelector('img')).toBeNull();
    expect(late.closest('label')).toHaveTextContent('2');
  });

  it('says once that the photo could not be loaded, and tries again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await turnOnSuggestions();
    turnOnLookup();
    vi.mocked(suggestFromSimilar).mockResolvedValue(suggestion({}));
    readsSuggestion(WILHELM);
    vi.mocked(downloadImageObject).mockResolvedValueOnce({
      data: null,
      error: new Error('offline'),
    } as never);
    renderForm({ stored: [FRONT] });

    await ask();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The photo could not be loaded. Please try again.',
    );
    expect(askForSuggestion).not.toHaveBeenCalled();
    await ask();
    expect(await screen.findByTestId('suggestion-title')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('only compares, without its own entry and without claiming to ask the AI, once the day is used up', async () => {
    await turnOnSuggestions();
    turnOnLookup();
    leaves({ account: 0, everyone: 412 });
    vi.mocked(suggestFromSimilar).mockResolvedValue(
      suggestion({ tags: ['Silver'] }),
    );
    renderForm({ stored: [FRONT] });
    expect(await screen.findByTestId('suggestions-spent')).toBeVisible();
    expect(suggestButton()).toHaveAccessibleName('Suggest');

    await ask();

    expect(await screen.findByTestId('suggestion-tag')).toBeVisible();
    expect(suggestFromSimilar).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ categoryId: 'coins', entryId: 'entry-1' }),
      expect.anything(),
    );
    expect(askForSuggestion).not.toHaveBeenCalled();
  });

  it('keeps the choice still while the entry is saved', async () => {
    await turnOnSuggestions();
    renderForm({ stored: [FRONT, BACK], disabled: true });

    expect(choice('Photo 2 of 2')).toBeDisabled();
  });
});
