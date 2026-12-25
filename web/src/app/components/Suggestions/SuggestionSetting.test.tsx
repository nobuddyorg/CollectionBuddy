// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  optIntoSuggestions,
  optOutOfSuggestions,
  readSuggestionOptIn,
} from '../../data/suggestionOptIn';
import { readSuggestionsLeft } from '../../data/suggestionsLeft';
import { I18nProvider } from '../../i18n/I18nProvider';
import { claimUserData } from '../../userData';
import { ToastProvider } from '../Toast/ToastProvider';
import { SuggestionSetting } from './SuggestionSetting';

vi.mock('../../data/suggestionOptIn');
vi.mock('../../data/suggestionsLeft', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/suggestionsLeft')>()),
  readSuggestionsLeft: vi.fn(),
}));

const databaseSays = (optedIn: boolean) =>
  vi
    .mocked(readSuggestionOptIn)
    .mockResolvedValue({ data: optedIn, error: null });

function renderSetting() {
  render(
    <I18nProvider>
      <ToastProvider>
        <SuggestionSetting />
      </ToastProvider>
    </I18nProvider>,
  );
  return screen.getByRole('checkbox', { name: 'AI suggestions from photos' });
}

/** The setting once the database has answered. */
async function renderKnownSetting() {
  const toggle = renderSetting();
  await waitFor(() => expect(toggle).toBeEnabled());
  return toggle;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('lang', 'en');
  claimUserData('uid-1');
  vi.mocked(readSuggestionsLeft)
    .mockReset()
    .mockResolvedValue({ data: { account: 87, everyone: 412 }, error: null });
  vi.mocked(readSuggestionOptIn).mockReset();
  databaseSays(false);
  vi.mocked(optIntoSuggestions).mockReset().mockResolvedValue({ error: null });
  vi.mocked(optOutOfSuggestions).mockReset().mockResolvedValue({ error: null });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SuggestionSetting', () => {
  it('is an unticked checkbox whose description says what is sent, when, and for whom it counts', async () => {
    const toggle = await renderKnownSetting();

    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription(
      /for new and for existing entries.* Only when you press AI suggestions are the photo, the collection's name and its tags sent to Cloudflare/,
    );
    expect(toggle).toHaveAccessibleDescription(
      /for your account on every device\..* people you let edit your collections can send photos .* only if that person has the setting on too.* even while you have the setting off/,
    );
  });

  it('shows its explanation only after the info button is pressed', async () => {
    const user = userEvent.setup();
    renderSetting();
    const info = screen.getByRole('button', {
      name: 'About AI suggestions from photos',
    });
    expect(info).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('suggestions-hint')).not.toBeVisible();

    await user.click(info);
    expect(info).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('suggestions-hint')).toBeVisible();

    await user.click(info);
    expect(screen.getByTestId('suggestions-hint')).not.toBeVisible();
  });

  it('turns the opt-in on and off from the keyboard', async () => {
    const user = userEvent.setup();
    const toggle = await renderKnownSetting();

    toggle.focus();
    await user.keyboard(' ');
    expect(toggle).toBeChecked();
    expect(optIntoSuggestions).toHaveBeenCalledExactlyOnceWith('uid-1');

    await user.keyboard(' ');
    expect(toggle).not.toBeChecked();
    await waitFor(() =>
      expect(optOutOfSuggestions).toHaveBeenCalledExactlyOnceWith('uid-1'),
    );
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  it('cannot be pressed until the account’s choice is known, then shows it', async () => {
    databaseSays(true);
    const toggle = renderSetting();
    expect(toggle).toBeDisabled();
    expect(toggle).not.toBeChecked();

    await waitFor(() => expect(toggle).toBeChecked());
    expect(toggle).toBeEnabled();
  });

  it('is off when the choice cannot be read, and reads it again when asked', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(readSuggestionOptIn).mockResolvedValue({
      data: null,
      error: new Error('offline'),
    });
    const toggle = renderSetting();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Setting not loaded.',
    );
    expect(toggle).toBeDisabled();
    expect(toggle).not.toBeChecked();
    expect(readSuggestionsLeft).not.toHaveBeenCalled();

    databaseSays(true);
    await userEvent.click(screen.getByTestId('suggestions-setting-retry'));

    await waitFor(() => expect(toggle).toBeChecked());
    expect(screen.queryByRole('alert')).toBeNull();
    // Its button gone, the focus stays in the setting.
    expect(document.activeElement).toContainElement(toggle);
    expect(document.body).not.toHaveFocus();
  });

  it('goes back and says so when a change cannot be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(optIntoSuggestions).mockResolvedValue({
      error: new Error('offline'),
    });
    const toggle = await renderKnownSetting();

    await userEvent.click(toggle);

    expect(
      (
        await screen.findAllByText(
          'The setting could not be saved. Please try again.',
        )
      )[0],
    ).toBeVisible();
    expect(toggle).not.toBeChecked();
  });

  it('shows what is left today only while it is on, and asks for it only then', async () => {
    const user = userEvent.setup();
    const toggle = await renderKnownSetting();
    expect(readSuggestionsLeft).not.toHaveBeenCalled();
    expect(screen.getByTestId('suggestions-quota')).toHaveTextContent(/^$/);

    await user.click(toggle);
    expect(
      await screen.findByText('Suggestions for 87 of 150 photos left today.'),
    ).toBeVisible();

    await user.click(toggle);
    expect(screen.getByTestId('suggestions-quota')).toHaveTextContent(/^$/);
  });
});
