import { expect, test } from '../fixture';

import { collectPageProblems, expectNoPageProblems } from '../helpers';
import { LOGIN_URL } from '../pages/login';

test.use({ locale: 'en-GB' });

// Prerendering runs in Node with real env vars, so only a browser catches code that breaks as a bundle.
test.describe('the deployed bundle', () => {
  test('loads without throwing', async ({ page }) => {
    const problems = collectPageProblems(page);
    await page.goto('', { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle(/CollectionBuddy/);
    expectNoPageProblems(problems);
  });

  // A chunk or font missing under a wrong base path 404s without throwing.
  test('asks for nothing the host cannot serve', async ({ on, page }) => {
    const refused: string[] = [];
    page.on('response', (response) => {
      if (response.status() >= 400) {
        refused.push(`${response.status()} ${response.url()}`);
      }
    });

    await on(page).login.do.open();
    expect(refused, 'requests the host refused').toEqual([]);
  });

  // Each one more holds back the first paint by a round trip; two that import the same CSS differently are enough to split it.
  test('holds back no page for more than one stylesheet', async ({
    request,
  }) => {
    for (const path of ['', 'login/', 'privacy/']) {
      const html = await (await request.get(path)).text();
      expect(html.match(/<link[^>]*rel="stylesheet"/g), path).toHaveLength(1);
    }
  });

  // Read from the served HTML: only a hint that is in it opens the connection before the scripts have run.
  test('names the catalogue’s server in its first HTML, and the login page does not', async ({
    request,
  }) => {
    const preconnect = /<link[^>]*rel="preconnect"[^>]*>/;
    const [link] = (await (await request.get('')).text()).match(preconnect) ?? [
      '',
    ];
    // Without crossorigin the browser opens a connection no request there can use.
    expect(link).toMatch(/href="https?:\/\/[^"/]+"/);
    expect(link).toContain('crossorigin');

    const login = await (await request.get('login/')).text();
    expect(login).not.toMatch(preconnect);
  });

  // No server redirect exists: the root page itself checks for a session and routes away.
  test('sends a signed-out visitor to the login page', async ({ page }) => {
    await page.goto('', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(LOGIN_URL);
  });

  test('serves the login page directly, too', async ({ on, page }) => {
    const problems = collectPageProblems(page);
    await on(page).login.do.open();
    await expect(on(page).login.locators.buttons.signIn).toBeVisible();
    expectNoPageProblems(problems);
  });

  // Must be the app's own 404 page, not a stack trace or a blank document.
  test('has something to say about a path that does not exist', async ({
    page,
  }) => {
    const response = await page.goto('no-such-page/', {
      waitUntil: 'domcontentloaded',
    });
    expect(response?.status()).toBeGreaterThanOrEqual(400);
    await expect(page.locator('body')).not.toBeEmpty();
  });

  // Opened directly: the harness answers an unknown path with its own 404, not the one the export ships.
  test('ships a not-found page that is still the app', async ({ on, page }) => {
    const problems = collectPageProblems(page);
    await page.goto('404.html', { waitUntil: 'networkidle' });

    await expect(on(page).notFound.locators.home).toHaveAttribute(
      'href',
      /\/$/,
    );
    // Rendered in the app's own layout, not as a bare error document.
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
    // A cold entry point, so the head scripts have to run here too.
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      /^(light|dark)$/,
    );
    await expect(page.locator('html')).toHaveAttribute('lang', /^(de|en)$/);

    expectNoPageProblems(problems);
  });
});
