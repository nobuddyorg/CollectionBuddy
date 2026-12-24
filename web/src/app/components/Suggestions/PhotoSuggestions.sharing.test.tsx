// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  readSuggestionOptIn,
  readSuggestionPermission,
} from '../../data/suggestionOptIn';
import { askForSuggestion } from '../../data/suggestions';
import {
  answers,
  leaves,
  photo,
  press,
  reads,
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

vi.mock('../../data/suggestions', () => ({ askForSuggestion: vi.fn() }));
vi.mock('../../data/suggestionOptIn');
vi.mock('../../data/suggestionsLeft', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/suggestionsLeft')>()),
  readSuggestionsLeft: vi.fn(),
}));
vi.mock('./suggestFromSimilar', () => ({ suggestFromSimilar: vi.fn() }));

const blocked = () => screen.findByTestId('suggestions-blocked');

beforeEach(startAfresh);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the photo step where a photo may not be sent', () => {
  it('asks for the collection’s permission only while suggestions are on', async () => {
    turnOnLookup();
    const { unmount } = renderForm();
    expect(readSuggestionPermission).not.toHaveBeenCalled();
    unmount();

    await turnOnSuggestions();
    renderForm();

    await waitFor(() =>
      expect(readSuggestionPermission).toHaveBeenCalledExactlyOnceWith('coins'),
    );
    expect(screen.queryByTestId('suggestions-blocked')).toBeNull();
  });

  it('says before any press that the owner has suggestions off, and sends nothing', async () => {
    await turnOnSuggestions();
    answers(readSuggestionPermission, 'owner_off');
    renderForm();

    expect(await blocked()).toHaveTextContent(
      /^Suggestions are off in this collectionThe collection's owner has not turned on .* no photo is sent from here to the AI\.You can fill in the entry yourself/,
    );
    await press('Suggest');

    expect(suggestButton()).toHaveAttribute('aria-disabled', 'true');
    expect(suggestButton()).toHaveFocus();
    expect(suggestButton()).toHaveAccessibleDescription(/no photo is sent/);
    expect(askForSuggestion).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Suggest sends/)).toBeNull();
    expect(status()).toBeEmptyDOMElement();
  });

  it('still takes a photo for the entry, without promising suggestions', async () => {
    await turnOnSuggestions();
    answers(readSuggestionPermission, 'owner_off');
    renderForm({ photos: [] });
    await blocked();
    expect(
      screen.getByText('Add a photo to the entry right away.'),
    ).toBeVisible();

    await userEvent.upload(
      screen.getByTestId('suggestions-choose-photo'),
      photo,
    );

    expect(screen.getByTestId('photos')).toHaveTextContent('1');
    expect(await blocked()).toBeVisible();
  });

  it('is the one message even when the day is used up as well', async () => {
    await turnOnSuggestions();
    answers(readSuggestionPermission, 'owner_off');
    leaves({ account: 0, everyone: 0 });
    renderForm();

    expect(await blocked()).toBeVisible();
    expect(screen.queryByTestId('suggestions-spent')).toBeNull();
  });

  it('leaves the lookup working', async () => {
    await turnOnSuggestions();
    turnOnLookup();
    answers(readSuggestionPermission, 'owner_off');
    vi.mocked(suggestFromSimilar).mockResolvedValue(
      suggestion({ tags: ['Silver'] }),
    );
    renderForm();
    expect(await blocked()).toHaveTextContent(/Suggest still compares/);
    expect(screen.queryByText(/photo itself stays on this device/)).toBeNull();

    await press('Suggest');

    expect(await screen.findByTestId('suggestion-tag')).toBeVisible();
    expect(askForSuggestion).not.toHaveBeenCalled();
  });

  it('sends nothing once the owner turned it off while the form was open', async () => {
    await turnOnSuggestions();
    renderForm();
    await screen.findByText(/87 of 150/);
    answers(readSuggestionPermission, 'owner_off');

    await press('Suggest');

    expect(await blocked()).toHaveTextContent('Suggestions are off in this');
    expect(askForSuggestion).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('asks again with another photo, as the owner may have turned it on', async () => {
    await turnOnSuggestions();
    answers(readSuggestionPermission, 'owner_off');
    readsSuggestion(WILHELM);
    renderForm({ photos: [] });
    await blocked();
    answers(readSuggestionPermission, 'allowed');

    await userEvent.upload(
      screen.getByTestId('suggestions-choose-photo'),
      photo,
    );
    await screen.findByText(/^Suggest sends/);
    await press('Suggest');

    expect(await screen.findByTestId('suggestion-title')).toBeVisible();
  });

  it.each([
    ['off', /^Suggestions from photos are off.*turned them off.*yourself/],
    [
      'no_access',
      /^No access to this collection.*cannot be saved here either\.$/,
    ],
  ] as const)(
    'says so when the function refuses first: %s',
    async (blocker, text) => {
      await turnOnSuggestions();
      reads({ kind: 'blocked', blocker });
      renderForm();

      await press('Suggest');

      expect(await blocked()).toHaveTextContent(text);
      expect(screen.queryByRole('alert')).toBeNull();
      await press('Suggest');
      expect(askForSuggestion).toHaveBeenCalledOnce();
    },
  );

  it('sends nothing while it cannot be asked, and offers another try', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await turnOnSuggestions();
    readsSuggestion(WILHELM);
    vi.mocked(readSuggestionPermission).mockResolvedValue({
      data: null,
      error: new Error('offline'),
    });
    renderForm();

    await press('Suggest');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'There was no answer. Please try again.',
    );
    expect(askForSuggestion).not.toHaveBeenCalled();

    answers(readSuggestionPermission, 'allowed');
    await press('Suggest');
    expect(await screen.findByTestId('suggestion-title')).toBeVisible();
  });
});

describe('the photo step and the account’s own switch', () => {
  it('appears once the switch is read as on, and stays away after a failed read', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(readSuggestionOptIn).mockResolvedValue({
      data: null,
      error: new Error('offline'),
    });
    const { unmount } = renderForm();
    await waitFor(() => expect(log).toHaveBeenCalled());
    expect(screen.queryByTestId('suggestions')).toBeNull();
    unmount();

    answers(readSuggestionOptIn, true);
    renderForm();

    expect(await screen.findByTestId('suggestions')).toBeVisible();
  });

  it('goes when it was turned off on another device', async () => {
    await turnOnSuggestions();
    answers(readSuggestionOptIn, false);

    renderForm();

    await waitFor(() => expect(screen.queryByTestId('suggestions')).toBeNull());
  });
});
