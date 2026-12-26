// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHeader } from './index.test-support';

// The menu lists the account's passkeys on open; these tests are about the rest of it.
vi.mock('../../data/passkeys', () => ({
  listPasskeys: vi.fn().mockResolvedValue({ data: [], error: null }),
  registerPasskey: vi.fn(),
  deletePasskey: vi.fn(),
}));
vi.mock('../../data/photoUsage', () => ({
  PHOTO_BYTES_PER_OWNER: 512 * 1024 * 1024,
  readPhotoUsage: vi.fn().mockResolvedValue({
    data: { photoCount: 3, usedBytes: 1024 * 1024 },
    error: null,
  }),
}));

// jsdom keeps localStorage across a file's tests; reset so each starts from the detected language.
beforeEach(() => {
  localStorage.clear();
});

async function openMenu() {
  const user = userEvent.setup();
  const rendered = renderHeader();
  await user.click(screen.getByRole('button', { name: /^Account menu/ }));
  return { user, ...rendered };
}

describe('Menu', () => {
  it('offers passkey sign-in to an account with an email', async () => {
    await openMenu();

    expect(await screen.findByTestId('passkey-setting')).toBeVisible();
  });

  it('leaves passkey sign-in out for the demo, whose anonymous user has no email', async () => {
    const user = userEvent.setup();
    renderHeader({ user: { email: '' } });
    await user.click(screen.getByRole('button', { name: 'Account menu' }));

    expect(screen.getByTestId('user-menu')).toBeVisible();
    expect(screen.queryByTestId('passkey-setting')).toBeNull();
  });

  it('has the title bar of every other window, naming whose account it is', async () => {
    const { user } = await openMenu();
    const menu = within(screen.getByTestId('user-menu'));

    expect(menu.getByText('Account menu')).toBeInTheDocument();
    expect(menu.getByText('collector@example.com')).toBeVisible();
    await user.click(menu.getByRole('button', { name: 'Close menu' }));
    expect(screen.queryByTestId('user-menu')).toBeNull();
  });

  it('shows the photo storage used', async () => {
    await openMenu();

    expect(await screen.findByText('3 photos · 1 of 512 MiB')).toBeVisible();
  });

  it('offers suggestions from photos beside the lookup, both off by default', async () => {
    await openMenu();

    for (const name of ['Look up by photo', 'AI suggestions from photos'])
      expect(screen.getByRole('checkbox', { name })).not.toBeChecked();
  });

  it('offers background removal, off by default', async () => {
    await openMenu();

    expect(
      screen.getByRole('checkbox', { name: 'Remove backgrounds' }),
    ).not.toBeChecked();
  });

  it('is closed until the account menu button is clicked', () => {
    renderHeader();
    expect(
      screen.queryByText('collector@example.com', { selector: 'div' }),
    ).toBeNull();
  });

  it('shows the signed-in address and language/theme controls once opened', async () => {
    await openMenu();
    const menu = document.getElementById('user-menu') as HTMLElement;
    expect(within(menu).getByText('collector@example.com')).toBeVisible();
    expect(within(menu).getByRole('button', { name: 'Deutsch' })).toBeVisible();
    expect(within(menu).getByRole('button', { name: 'English' })).toBeVisible();
  });

  // "Dark" and "Black" sit side by side; only the group says which setting each belongs to.
  it('groups each setting’s choices under its caption', async () => {
    await openMenu();
    const choicesOf = (setting: string) =>
      within(screen.getByRole('group', { name: setting }))
        .getAllByRole('button')
        .map((button) => button.textContent);

    expect(choicesOf('Language')).toEqual(['Deutsch', 'English']);
    expect(choicesOf('Appearance')).toEqual(['System', 'Light', 'Dark']);
    expect(choicesOf('Photo background')).toEqual(['Theme', 'Black', 'White']);
  });

  it('marks the active language as pressed', async () => {
    await openMenu();
    const menu = document.getElementById('user-menu') as HTMLElement;
    // jsdom's navigator.language is 'en-US', so pickLanguage() lands on 'en'.
    expect(
      within(menu).getByRole('button', { name: 'English' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(menu).getByRole('button', { name: 'Deutsch' }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('switches language when a segment is clicked', async () => {
    const { user } = await openMenu();
    const menu = document.getElementById('user-menu') as HTMLElement;
    await user.click(within(menu).getByRole('button', { name: 'Deutsch' }));
    expect(
      within(menu).getByRole('button', { name: 'Deutsch' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('switches theme preference when a segment is clicked', async () => {
    const { user } = await openMenu();
    const menu = document.getElementById('user-menu') as HTMLElement;
    const dark = within(menu).getByRole('button', { name: 'Dark' });
    await user.click(dark);
    expect(dark).toHaveAttribute('aria-pressed', 'true');
  });

  it('follows the theme for photo backgrounds until black or white is chosen', async () => {
    const { user } = await openMenu();
    const menu = document.getElementById('user-menu') as HTMLElement;
    const theme = within(menu).getByRole('button', { name: 'Theme' });
    const black = within(menu).getByRole('button', { name: 'Black' });
    expect(theme).toHaveAttribute('aria-pressed', 'true');

    await user.click(black);

    expect(black).toHaveAttribute('aria-pressed', 'true');
    expect(theme).toHaveAttribute('aria-pressed', 'false');
    expect(localStorage.getItem('photoBackdrop')).toBe('black');
  });

  it('closes from its own close button, leaving focus on the trigger', async () => {
    const { user } = await openMenu();
    const trigger = screen.getByRole('button', { name: /^Account menu/ });
    const menu = document.getElementById('user-menu') as HTMLElement;

    await user.click(within(menu).getByRole('button', { name: 'Close menu' }));

    expect(document.getElementById('user-menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  // next.config.ts's trailingSlash adds the slash to /privacy in a build.
  it.each([
    ['privacy notice', 'Privacy', '/privacy'],
    ['Impressum', 'Legal notice', 'https://nobuddy.org/about'],
  ])('links the %s, closing the menu on the way', async (_, name, href) => {
    const { user } = await openMenu();
    const menu = document.getElementById('user-menu') as HTMLElement;
    const link = within(menu).getByRole('link', { name });
    expect(link).toHaveAttribute('href', href);
    // jsdom cannot navigate; cancelled, the click still reaches the menu's handler.
    link.addEventListener('click', (event) => event.preventDefault());
    await user.click(link);
    expect(document.getElementById('user-menu')).toBeNull();
  });

  it('signs out and closes the menu when sign out is clicked', async () => {
    const onSignOut = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderHeader({ onSignOut });
    await user.click(screen.getByRole('button', { name: /^Account menu/ }));
    const menu = document.getElementById('user-menu') as HTMLElement;
    const signOut = within(menu).getByRole('button', { name: 'Sign out' });
    await user.click(signOut);
    expect(onSignOut).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(document.getElementById('user-menu')).toBeNull();
    });
  });

  it('opens help, closes the menu and leaves focus on the trigger for the dialog to return to', async () => {
    const onOpenHelp = vi.fn();
    const user = userEvent.setup();
    renderHeader({ onOpenHelp });
    const trigger = screen.getByRole('button', { name: /^Account menu/ });
    await user.click(trigger);
    const menu = document.getElementById('user-menu') as HTMLElement;
    await user.click(within(menu).getByRole('button', { name: 'Help' }));
    expect(onOpenHelp).toHaveBeenCalledTimes(1);
    expect(document.getElementById('user-menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('starts the account deletion, closes the menu and leaves focus on the trigger for the confirmation to return to', async () => {
    const onDeleteAccount = vi.fn();
    const user = userEvent.setup();
    renderHeader({ onDeleteAccount });
    const trigger = screen.getByRole('button', { name: /^Account menu/ });
    await user.click(trigger);
    const menu = document.getElementById('user-menu') as HTMLElement;
    await user.click(
      within(menu).getByRole('button', { name: 'Delete account' }),
    );
    expect(onDeleteAccount).toHaveBeenCalledTimes(1);
    expect(document.getElementById('user-menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('names the help shortcut for assistive tech rather than in the button name', async () => {
    await openMenu();
    const menu = document.getElementById('user-menu') as HTMLElement;
    const help = within(menu).getByRole('button', { name: 'Help' });
    expect(help).toHaveAttribute('aria-keyshortcuts', 'Control+/ Meta+/');
    expect(within(help).getByText('Ctrl+/')).toBeVisible();
  });
});
