import { type Locator } from '@playwright/test';

import { expect, test } from './test';

import { themeAttribute } from '../helpers';
import { keepSwitchInPage } from './suggestionStubs';

// The only place either is changed; the signed-out specs seed that storage.
test.use({ locale: 'en-GB' });

/** Where the menu's settings end on the right: one place, or some of them stick out of the column. */
async function rightEdgesIn(settings: Locator) {
  const edges = await settings.evaluateAll((elements) =>
    elements.map((element) =>
      Math.round(element.getBoundingClientRect().right),
    ),
  );
  expect(edges.length).toBeGreaterThan(6);
  return [...new Set(edges)];
}

/** Where the words of a link or button are, as its box fills the whole cell. */
const wordsOf = (item: Locator) =>
  item.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const { left, right } = range.getBoundingClientRect();
    return { left, right, middle: (left + right) / 2 };
  });

test.describe('the account menu', () => {
  test.beforeEach(async ({ on, page }) => {
    await keepSwitchInPage(page);
    await on(page).categories.do.load();
    await on(page).account.do.open();
  });

  test('changes the appearance, and the next visit arrives in it', async ({
    on,
    page,
  }) => {
    expect(await themeAttribute(page)).not.toBe('dark');

    await on(page).account.do.chooseTheme('dark');
    await expect.poll(() => themeAttribute(page)).toBe('dark');

    // Before hydration: the head script found it, with no flash to fix up.
    await page.reload({ waitUntil: 'domcontentloaded' });
    expect(await themeAttribute(page)).toBe('dark');
  });

  test('changes the language, and the next visit arrives in it', async ({
    on,
    page,
  }) => {
    await on(page).account.do.chooseLanguage('de');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(on(page).categories.locators.texts.label).toHaveText(
      'Sammlung',
    );

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  });

  // Drawn inside the segment in its own text colour: the rounded frame clips a ring drawn around it.
  test('shows a keyboard user which language has focus', async ({
    on,
    page,
  }) => {
    const { de, en } = on(page).account.locators.languages;
    await en.press('Shift+Tab');

    await expect(de).toBeFocused();
    await expect(de).toHaveCSS('outline-style', 'solid');
    await expect(de).toHaveCSS('outline-offset', '-2px');
  });

  test('fills a phone’s screen and closes from its own button; on a wider screen it drops down, with no such button', async ({
    on,
    page,
  }) => {
    const account = on(page).account;
    await expect(account.locators.buttons.close).toBeHidden();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(account()).toBeVisible();
    expect(await account().boundingBox()).toEqual({
      x: 0,
      y: 0,
      width: 390,
      height: 844,
    });

    const close = await account.locators.buttons.close.boundingBox();
    expect(Math.min(close!.width, close!.height)).toBeGreaterThanOrEqual(48);
    await account.do.close();
    await expect(account()).toBeHidden();
    await expect(account.locators.buttons.open).toBeFocused();
  });

  test('stays inside a short window and scrolls to its last item', async ({
    on,
    page,
  }) => {
    const account = on(page).account;
    await page.setViewportSize({ width: 1280, height: 600 });

    const menu = await account().boundingBox();
    expect(menu!.y + menu!.height).toBeLessThanOrEqual(600);
    await account.locators.buttons.deleteAccount.scrollIntoViewIfNeeded();
    await expect(account.locators.buttons.deleteAccount).toBeInViewport();
  });

  test('shows every setting and action in a laptop window, every photo feature on, without scrolling', async ({
    on,
    page,
  }) => {
    const account = on(page).account;
    await page.setViewportSize({ width: 1280, height: 720 });
    await account.do.toggleBackgroundRemoval();
    await account.do.toggleLookup();
    await expect(account.locators.lookup.download).toBeVisible();
    await account.do.toggleSuggestions();
    await expect(account.locators.suggestions.quota).not.toBeEmpty();

    const menu = await account().boundingBox();
    expect(menu!.y + menu!.height).toBeLessThanOrEqual(720);
    await expect(account.locators.buttons.deleteAccount).toBeInViewport({
      ratio: 1,
    });
  });

  // A Galaxy S24 is 360 px wide; Chrome leaves a page about 640 of its 780 px, an installed app about 700.
  for (const { quota, left, shown } of [
    {
      quota: 'some suggestions left',
      left: { account_left: 87, everyone_left: 87 },
      shown: 'für 87 von 150 Fotos',
    },
    {
      quota: 'everyone’s used up',
      left: { account_left: 87, everyone_left: 0 },
      shown: 'Kontingent aufgebraucht',
    },
  ]) {
    test(`fits a phone’s browser, every photo feature on, two passkeys saved and ${quota}, without scrolling`, async ({
      on,
      page,
    }) => {
      const account = on(page).account;
      const answer = (json: unknown) => ({
        json,
        headers: { 'access-control-allow-origin': '*' },
      });
      await page.route('**/rest/v1/rpc/suggestions_left', (route) =>
        route.fulfill(answer(left)),
      );
      await page.route('**/auth/v1/passkeys*', (route) =>
        route.fulfill(
          answer(
            ['Google Password Manager', 'iCloud-Schlüsselbund'].map(
              (friendly_name) => ({
                id: friendly_name,
                friendly_name,
                created_at: '2026-12-01T10:00:00Z',
              }),
            ),
          ),
        ),
      );
      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 360, height: 640 });
      await account.do.open();
      // The longer texts.
      await account.do.chooseLanguage('de');
      await account.do.toggleBackgroundRemoval();
      await account.do.toggleLookup();
      await expect(account.locators.lookup.download).toBeVisible();
      await account.do.toggleSuggestions();
      await expect(account.locators.suggestions.quota).toContainText(shown);
      await expect(account.locators.passkeys.saved).toHaveCount(2);
      expect(await rightEdgesIn(account.locators.rightEdge)).toEqual([
        360 - 16,
      ]);
      // The actions keep to the same edges, the one in between to the middle.
      const { impressumLink, privacyLink, buttons } = account.locators;
      for (const first of [buttons.help, buttons.signOut])
        expect((await wordsOf(first)).left).toBeCloseTo(16, 0);
      expect((await wordsOf(privacyLink)).middle).toBeCloseTo(180, 0);
      for (const last of [impressumLink, buttons.deleteAccount])
        expect((await wordsOf(last)).right).toBeCloseTo(360 - 16, 0);

      await expect(buttons.deleteAccount).toBeInViewport({
        ratio: 1,
      });
    });
  }

  test('links the Impressum, and the privacy notice, which leads back to the catalogue', async ({
    on,
    page,
  }) => {
    await expect(on(page).account.locators.impressumLink).toHaveAttribute(
      'href',
      'https://nobuddy.org/about',
    );
    await on(page).account.locators.privacyLink.click();
    await expect(on(page).privacy.locators.title).toHaveText('Privacy notice');
    await expect(on(page).privacy.locators.contact).toHaveAttribute(
      'href',
      'mailto:info@nobuddy.org',
    );

    await on(page).privacy.locators.back.click();
    await expect(on(page).categories.locators.selected).not.toBeEmpty();
  });
});
