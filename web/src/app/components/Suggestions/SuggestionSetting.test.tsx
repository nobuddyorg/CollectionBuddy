// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readSuggestionsLeft } from '../../data/suggestionsLeft';
import { I18nProvider } from '../../i18n/I18nProvider';
import { claimUserData } from '../../userData';
import { SuggestionSetting } from './SuggestionSetting';
import { suggestionStorageKey } from './useSuggestionPreference';

vi.mock('../../data/suggestionsLeft', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/suggestionsLeft')>()),
  readSuggestionsLeft: vi.fn(),
}));

function renderSetting() {
  render(
    <I18nProvider>
      <SuggestionSetting />
    </I18nProvider>,
  );
  return screen.getByRole('checkbox', { name: 'Suggestions from photos' });
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('lang', 'en');
  claimUserData('uid-1');
  vi.mocked(readSuggestionsLeft)
    .mockReset()
    .mockResolvedValue({ data: { account: 87, everyone: 412 }, error: null });
});

describe('SuggestionSetting', () => {
  it('is an unticked checkbox whose description says what is sent, where and when', () => {
    const toggle = renderSetting();

    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription(
      /Only when you press Suggest are the photo, the collection's name and its tags sent to Cloudflare/,
    );
  });

  it('shows its explanation only after the info button is pressed', async () => {
    const user = userEvent.setup();
    renderSetting();
    const info = screen.getByRole('button', {
      name: 'About suggestions from photos',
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
    const toggle = renderSetting();

    toggle.focus();
    await user.keyboard(' ');
    expect(toggle).toBeChecked();
    expect(localStorage.getItem(suggestionStorageKey('uid-1'))).toBe('on');

    await user.keyboard(' ');
    expect(toggle).not.toBeChecked();
    expect(localStorage.getItem(suggestionStorageKey('uid-1'))).toBeNull();
  });

  it('shows what is left today only while it is on, and asks for it only then', async () => {
    const user = userEvent.setup();
    const toggle = renderSetting();
    expect(readSuggestionsLeft).not.toHaveBeenCalled();
    expect(screen.queryByTestId('suggestions-quota')).toBeNull();

    await user.click(toggle);
    expect(
      await screen.findByText('Suggestions for 87 of 100 photos left today.'),
    ).toBeVisible();

    await user.click(toggle);
    expect(screen.queryByTestId('suggestions-quota')).toBeNull();
  });
});
