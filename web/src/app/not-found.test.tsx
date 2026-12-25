// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { I18nProvider } from './i18n/I18nProvider';
import NotFound from './not-found';

describe('NotFound', () => {
  it("says so in the app's language, and leads back", () => {
    window.localStorage.setItem('lang', 'de');
    render(
      <I18nProvider>
        <NotFound />
      </I18nProvider>,
    );

    expect(
      screen.getByRole('heading', { name: 'Diese Seite gibt es nicht' }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: /Zurück zu CollectionBuddy/ }),
    ).toHaveAttribute('href', '/');
  });
});
