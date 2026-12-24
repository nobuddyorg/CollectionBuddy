// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { FormQuotaNote, MenuQuotaNote } from './QuotaNote';
import { clockTime, type SuggestionQuota } from './suggestionQuota';
import type { SwitchState } from './suggestionSwitch';

const MIDNIGHT = Date.parse('2026-12-25T00:00:00Z');
const LOCAL_TIME = clockTime(MIDNIGHT, navigator.language);

const inForm = (quota: SuggestionQuota, similar = false) =>
  render(
    <I18nProvider>
      <FormQuotaNote
        id="note"
        permission="allowed"
        quota={quota}
        similar={similar}
      />
    </I18nProvider>,
  );
const inMenu = (
  quota: SuggestionQuota,
  {
    state = 'on',
    onRetry = vi.fn(),
  }: { state?: SwitchState; onRetry?: () => void } = {},
) =>
  render(
    <I18nProvider>
      <MenuQuotaNote state={state} quota={quota} onRetry={onRetry} />
    </I18nProvider>,
  );
const note = () => screen.getByTestId('suggestions-quota');

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('lang', 'en');
});

describe.each([
  ['form', (quota: SuggestionQuota) => inForm(quota)],
  ['menu', (quota: SuggestionQuota) => inMenu(quota)],
])('the quota in the %s', (_, renderNote) => {
  it.each([
    ['account', 'en', /^Suggestions for 87 of 150 photos left today\.$/],
    [
      'everyone',
      'en',
      /^87 of 600 photos left today for all accounts together\.$/,
    ],
    ['account', 'de', /^Heute noch Vorschläge für 87 von 150 Fotos\.$/],
    [
      'everyone',
      'de',
      /^Heute noch 87 von 600 Fotos für .+ Konten zusammen\.$/,
    ],
  ] as const)(
    'says how many are left, counted for the %s, in %s',
    (owner, language, text) => {
      localStorage.setItem('lang', language);
      renderNote({ kind: 'left', owner, count: 87, startsAgain: MIDNIGHT });

      expect(note()).toHaveTextContent(text);
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    },
  );

  it.each([
    ['while loading', { kind: 'loading' }],
    ['after a failed read', { kind: 'unknown', startsAgain: MIDNIGHT }],
  ] as const)('claims no number %s', (__, quota) => {
    renderNote(quota);

    expect(note()).toHaveTextContent(/^$/);
  });
});

describe('a day used up', () => {
  it.each([
    [
      'account',
      'You have asked for suggestions for 150 photos today, the most in one day.',
    ],
    [
      'everyone',
      "Today's suggestions for all accounts (at most 600 photos) are used up.",
    ],
  ] as const)(
    'is announced in the form: whose it was (%s), until when, and what still works',
    (owner, whose) => {
      inForm({ kind: 'spent', owner, startsAgain: MIDNIGHT });

      const spent = screen.getByRole('status');
      expect(spent).toHaveTextContent(`Daily quota used up${whose}`);
      expect(spent).toHaveTextContent(
        `Until ${LOCAL_TIME}, no photo is analysed by the AI or sent to Cloudflare.`,
      );
      expect(spent).toHaveTextContent(
        /You can fill in the entry yourself .* tags are still offered while you type/,
      );
      expect(spent).not.toHaveTextContent('compares');
      expect(note()).not.toHaveTextContent('left today');
    },
  );

  it('says that the lookup still compares where it is on', () => {
    inForm({ kind: 'spent', owner: 'account', startsAgain: MIDNIGHT }, true);

    expect(screen.getByRole('status')).toHaveTextContent(
      'Suggest still compares a numeric fingerprint of the photo with your entries.',
    );
  });

  it('is one line in the menu', () => {
    inMenu({ kind: 'spent', owner: 'account', startsAgain: MIDNIGHT });

    expect(screen.getByRole('status')).toHaveTextContent(
      new RegExp(`^Daily quota used up until ${LOCAL_TIME}$`),
    );
  });
});

describe('the line under the setting', () => {
  it.each(['off', 'unknown'] as const)(
    'is held empty while the setting is %s, so nothing moves later',
    (state) => {
      inMenu(
        { kind: 'spent', owner: 'account', startsAgain: MIDNIGHT },
        { state },
      );

      expect(note()).toHaveTextContent(/^$/);
      expect(note().parentElement).toHaveClass('min-h-6');
    },
  );

  it.each([
    ['en', 'Setting not loaded. Try again'],
    ['de', 'Einstellung nicht geladen. Erneut versuchen'],
  ])(
    'offers to read a setting that failed to load again, in %s',
    async (language, text) => {
      localStorage.setItem('lang', language);
      const onRetry = vi.fn();
      inMenu({ kind: 'loading' }, { state: 'unreadable', onRetry });
      expect(screen.getByRole('alert')).toHaveTextContent(text);

      await userEvent.click(screen.getByRole('button'));

      expect(onRetry).toHaveBeenCalledOnce();
    },
  );
});
