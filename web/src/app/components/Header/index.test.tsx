// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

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

describe('Header', () => {
  // Same mark as the login page: an ink rule under "Collection", the accent on "Buddy".
  it('renders the wordmark in two parts', () => {
    renderHeader();
    expect(screen.getByText('Collection')).toBeVisible();
    expect(screen.getByText('Buddy')).toBeVisible();
  });

  it('underscores "Collection" and puts the accent on "Buddy"', () => {
    renderHeader();
    expect(screen.getByText('Collection').className).toContain('border-b-2');
    expect(screen.getByText('Buddy').className).toContain('text-accent');
  });

  it('shows the signed-in address', () => {
    renderHeader();
    expect(screen.getByText('collector@example.com')).toBeVisible();
  });

  // The address is hidden on a phone, so the name spells out both; WCAG 2.5.3 wants the visible one in it.
  it('names the account menu button by what it does and the address it shows', () => {
    renderHeader();
    expect(
      screen.getByRole('button', {
        name: 'Account menu: collector@example.com',
      }),
    ).toHaveAttribute('title', 'Account menu');
  });

  describe('with a configured base path', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('prefixes the logo image with the configured base path', () => {
      vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '/collectionbuddy');
      const { container } = renderHeader();
      expect(container.querySelector('img')).toHaveAttribute(
        'src',
        '/collectionbuddy/logo-header.svg',
      );
    });
  });

  it('names the account menu alone when there is no email to show', () => {
    renderHeader({ user: { email: '' } });
    expect(screen.getByRole('button', { name: 'Account menu' })).toBeVisible();
  });
});
