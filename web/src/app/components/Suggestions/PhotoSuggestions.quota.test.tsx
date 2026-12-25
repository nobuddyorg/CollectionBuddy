// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { askForSuggestion } from '../../data/suggestions';
import { readSuggestionsLeft } from '../../data/suggestionsLeft';
import {
  photo,
  suggestion,
  WILHELM,
  renderForm,
  turnOnSuggestions,
  turnOnLookup,
  reads,
  readsSuggestion,
  leaves,
  suggestButton,
  status,
  ask,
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

describe('today’s quota for the photo step', () => {
  it('is shown before a photo is chosen, and not asked for while suggestions are off', async () => {
    turnOnLookup();
    const { unmount } = renderForm({ photos: [] });
    expect(screen.queryByTestId('suggestions-quota')).toBeNull();
    expect(readSuggestionsLeft).not.toHaveBeenCalled();
    unmount();

    await turnOnSuggestions();
    renderForm({ photos: [] });

    expect(
      await screen.findByText('Suggestions for 87 of 150 photos left today.'),
    ).toBeVisible();
  });

  it('counts again when another photo is chosen, after each answer, and describes the button', async () => {
    await turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm({ photos: [] });
    leaves({ account: 86, everyone: 412 });
    await userEvent.upload(
      screen.getByTestId('suggestions-choose-photo'),
      photo,
    );
    expect(await screen.findByText(/86 of 150/)).toBeVisible();

    leaves({ account: 85, everyone: 412 });
    await ask();

    expect(await screen.findByText(/85 of 150/)).toBeVisible();
    expect(suggestButton()).toHaveAccessibleDescription(
      'Suggestions for 85 of 150 photos left today.',
    );
  });

  it('is not asked for a new photo while only the lookup is on', async () => {
    turnOnLookup();
    renderForm({ photos: [] });

    await userEvent.upload(
      screen.getByTestId('suggestions-choose-photo'),
      photo,
    );

    expect(suggestButton()).toHaveAccessibleDescription('');
    expect(readSuggestionsLeft).not.toHaveBeenCalled();
  });

  it('stops Suggest before any press once it is used up, says so, and keeps the button’s focus', async () => {
    await turnOnSuggestions();
    leaves({ account: 0, everyone: 412 });
    renderForm();

    expect(await screen.findByTestId('suggestions-spent')).toHaveTextContent(
      /used up.*suggestions for 150 photos.*no photo is analysed.*fill in the entry yourself/,
    );
    await ask();

    expect(suggestButton()).toHaveAttribute('aria-disabled', 'true');
    expect(suggestButton()).toHaveFocus();
    expect(suggestButton()).toHaveAccessibleName('Suggest');
    expect(suggestButton()).toHaveAccessibleDescription(/no photo is/);
    expect(askForSuggestion).not.toHaveBeenCalled();
    expect(screen.queryByText(/^"AI suggestions" sends/)).toBeNull();
    expect(status()).toBeEmptyDOMElement();
  });

  it('promises no suggestion for a photo while nothing is left', async () => {
    await turnOnSuggestions();
    leaves({ account: 0, everyone: 412 });
    renderForm({ photos: [] });

    expect(
      await screen.findByText('Add a photo to the entry right away.'),
    ).toBeVisible();
    expect(screen.getByTestId('suggestions-spent')).toBeVisible();
    expect(screen.queryByText(/get suggestions for it/)).toBeNull();
  });

  it('leaves the lookup working once it is used up, and says nothing is sent', async () => {
    await turnOnSuggestions();
    turnOnLookup();
    leaves({ account: 87, everyone: 0 });
    vi.mocked(suggestFromSimilar).mockResolvedValue(
      suggestion({ tags: ['Silver'] }),
    );
    renderForm();
    expect(await screen.findByTestId('suggestions-spent')).toHaveTextContent(
      'at most 600',
    );
    expect(screen.getByTestId('suggestions-spent')).toHaveTextContent(
      /no photo is .* sent to Cloudflare.*Suggest still compares/,
    );
    expect(screen.queryByText(/photo itself stays on this device/)).toBeNull();

    await ask();

    expect(await screen.findByTestId('suggestion-tag')).toBeVisible();
    expect(askForSuggestion).not.toHaveBeenCalled();
  });

  it('says it once when the function refuses first', async () => {
    await turnOnSuggestions();
    reads({ kind: 'spent', owner: 'everyone' });
    renderForm();

    await ask();

    expect(await screen.findByTestId('suggestions-spent')).toHaveTextContent(
      'suggestions for all accounts',
    );
    expect(screen.queryByRole('alert')).toBeNull();
    await ask();
    expect(askForSuggestion).toHaveBeenCalledOnce();
  });

  it('leaves suggesting to the server when it cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(readSuggestionsLeft).mockResolvedValue({
      data: null,
      error: new Error('offline'),
    });
    await turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm();

    await ask();

    expect(await screen.findByTestId('suggestion-title')).toBeVisible();
    expect(screen.getByTestId('suggestions-quota')).toHaveTextContent(/^$/);
  });
});
