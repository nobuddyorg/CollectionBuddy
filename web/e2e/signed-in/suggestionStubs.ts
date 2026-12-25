import { expect, type Page } from '@playwright/test';

import type { PageTree } from '../pages';

const ANY_ORIGIN = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

const FUNCTION = '**/functions/v1/suggest';

/** Answers in the function's place, and counts how often it was asked. */
export async function answerSuggest(
  page: Page,
  {
    status = 200,
    json,
    when = Promise.resolve(),
  }: { status?: number; json: unknown; when?: Promise<void> },
) {
  const asked: string[] = [];
  await page.route(FUNCTION, async (route) => {
    asked.push(route.request().method());
    await when;
    await route.fulfill({
      status,
      json,
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  return asked;
}

/** Keeps the account's switch for suggestions in this page: the seeded collector is shared, and one test's switch must not reach the next. */
export async function keepSwitchInPage(page: Page) {
  const optedIn = new Set<string>();
  const accountIn = (url: string) =>
    new URL(url).searchParams.get('user_id')?.replace('eq.', '') ?? '';
  await page.route('**/rest/v1/suggestion_opt_ins*', async (route) => {
    const request = route.request();
    const method = request.method();
    if (method === 'GET') {
      const account = accountIn(request.url());
      const json = optedIn.has(account) ? [{ user_id: account }] : [];
      return route.fulfill({ json, headers: ANY_ORIGIN });
    }
    if (method === 'POST')
      optedIn.add((request.postDataJSON() as { user_id: string }).user_id);
    if (method === 'DELETE') optedIn.delete(accountIn(request.url()));
    return route.fulfill({ status: 204, headers: ANY_ORIGIN });
  });
  await page.route('**/rest/v1/rpc/*suggestion_blocker', (route) =>
    route.fulfill({
      json: optedIn.size > 0 ? null : 'off',
      headers: ANY_ORIGIN,
    }),
  );
}

export async function turnOnSuggestions(app: PageTree, page: Page) {
  await app.account.do.open();
  await app.account.do.toggleSuggestions();
  await expect(app.account.locators.suggestions.toggle).toBeChecked();
  await page.keyboard.press('Escape');
}
