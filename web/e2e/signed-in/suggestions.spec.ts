import { readFileSync } from 'node:fs';

import { type Page } from '@playwright/test';

import { expect, test } from './test';

import { expectNoSeriousA11yViolations } from '../axe';
import { test as noisyTest } from '../fixture';
import type { PageTree } from '../pages';
import { removeEntriesTitled } from './cleanup';
import { OTHER_AUTH_STATE_PATH, SEED } from './fixtures';
import {
  answerGeocoder,
  discPhoto,
  itemPhoto,
  photonFeature,
  PHOTO_ARRIVES,
  uniqueName,
} from './helpers';
import { serveStandInModel, turnOnLookup } from './lookupModel';

const FUNCTION = '**/functions/v1/suggest';

/** Answers in the function's place, and counts how often it was asked. */
async function answerSuggest(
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

/** What the database says is left today, in place of its own count. */
async function answerSuggestionsLeft(
  page: Page,
  left: { account_left: number; everyone_left: number },
) {
  await page.route('**/rest/v1/rpc/suggestions_left', (route) =>
    route.fulfill({
      json: left,
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
}

async function turnOnSuggestions(app: PageTree, page: Page) {
  await app.account.do.open();
  await app.account.do.toggleSuggestions();
  await expect(app.account.locators.suggestions.toggle).toBeChecked();
  await page.keyboard.press('Escape');
}

/** Puts the second collector's session in place of the one signed in, as signing in on the same browser would. */
async function signInAsTheOther(page: Page) {
  const state = JSON.parse(readFileSync(OTHER_AUTH_STATE_PATH, 'utf8')) as {
    origins: { localStorage: { name: string; value: string }[] }[];
  };
  const [session] = state.origins[0].localStorage;
  await page.evaluate(
    ({ name, value }) => window.localStorage.setItem(name, value),
    session,
  );
  await page.reload();
}

test.use({ locale: 'en-GB' });
noisyTest.use({ locale: 'en-GB' });

test.describe.configure({ timeout: 120_000 });

test.describe('suggestions from a photo', () => {
  test.beforeEach(async ({ on, page }) => {
    await on(page).categories.do.open(SEED.suggestionCategory);
  });

  test('are off by default: a new entry offers no photo, and nothing is sent', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const asked = await answerSuggest(page, { json: {} });
    await app.account.do.open();
    await expect(app.account.locators.suggestions.toggle).not.toBeChecked();
    await app.account.do.toggleSuggestionsHint();
    await expect(app.account.locators.suggestions.hint).toContainText(
      'sent to Cloudflare',
    );
    await page.keyboard.press('Escape');

    await app.catalogue.do.openEntryForm();

    await expect(app.form.locators.inputs.title).toBeVisible();
    await expect(app.suggestions()).toHaveCount(0);
    expect(asked).toEqual([]);
  });

  test('fill the form with what is picked, and the photo is stored with the entry', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const title = uniqueName('Kaiser Wilhelm II.');
    await answerGeocoder(page, [photonFeature('Berlin', [13.405, 52.52])]);
    const asked = await answerSuggest(page, {
      json: {
        title,
        other_titles: [],
        place: 'Berlin',
        tags: ['silber', 'Kaiserreich', 'Fundbüro'],
        text: '5 MARK / 1913',
      },
    });
    await turnOnSuggestions(app, page);
    const suggestions = app.suggestions;
    try {
      await app.catalogue.do.openEntryForm();
      await suggestions.do.choosePhoto(
        await itemPhoto(page, testInfo.outputPath('coin.png')),
      );
      await expect(app.form.locators.attachedPhoto).toBeVisible();
      await expect(suggestions()).toContainText('to Cloudflare');
      expect(asked).toEqual([]);

      await suggestions.do.suggest();

      await expect(suggestions.locators.status).toHaveText(/^5 suggestions/);
      expect(asked).toEqual(['POST']);
      await expect(suggestions.locators.chips.tags).toHaveCount(2);
      await expect(suggestions.newMark('Kaiserreich')).toBeVisible();
      // The collection's own spelling, and so not new.
      await expect(suggestions.newMark('Silber')).toHaveCount(0);
      await expect(app.form.locators.inputs.title).toHaveValue('');
      await expectNoSeriousA11yViolations(page, testInfo);

      await expect(suggestions.locators.names).toHaveCount(0);
      await suggestions.do.useTitle(title);
      await expect(app.form.locators.inputs.title).toHaveValue(title);
      await suggestions.do.useTag('Silber');
      await expect(app.form.tag('Silber')).toBeVisible();
      await suggestions.do.useAll();
      await expect(app.form.locators.inputs.place).toHaveValue('Berlin');
      await expect(app.form.locators.inputs.description).toHaveValue(
        '5 MARK / 1913',
      );
      await expect(suggestions.locators.status).toHaveText(
        'Every suggestion is used.',
      );
      // Correcting a letter does not bring the suggestion back.
      await app.form.do.fill({ description: '3 MARK / 1913' });
      await expect(suggestions.locators.status).toHaveText(
        'Every suggestion is used.',
      );
      await app.form.do.submit();

      const card = app.catalogue.card(title);
      await expect(card.locators.images).toBeVisible({
        timeout: PHOTO_ARRIVES,
      });
      await expect(card.locators.place).toHaveText('Berlin');
      await expect(card.locators.tags).toHaveText(['Kaiserreich', 'Silber']);
      await expect(card.locators.description).toHaveText('3 MARK / 1913');
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('offer several names as one choice: the second is taken, the rest filled in beside it, and the entry saved under it', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const { suggestions } = app;
    const second = uniqueName('Wappen Elsass');
    await answerGeocoder(page, [photonFeature('Elsass', [7.5, 48.3])]);
    await answerSuggest(page, {
      json: {
        title: 'Storch in Elsass',
        other_titles: [second],
        place: 'Elsass',
        tags: ['Tier'],
        text: 'Alsace',
      },
    });
    await turnOnSuggestions(app, page);
    try {
      await app.catalogue.do.openEntryForm();
      await suggestions.do.choosePhoto(
        await itemPhoto(page, testInfo.outputPath('medal.png')),
      );
      await suggestions.do.suggest();
      await expect(suggestions.locators.status).toHaveText(/^4 suggestions/);
      await expect(suggestions.locators.names).toHaveAccessibleName(
        'Title – choose one',
      );
      await expect(suggestions.locators.chips.titles).toHaveText([
        'Storch in Elsass',
        second,
      ]);
      await expectNoSeriousA11yViolations(page, testInfo);

      await suggestions.do.useTitle(second);

      const { title } = app.form.locators.inputs;
      await expect(title).toHaveValue(second);
      await expect(suggestions.locators.chips.titles).toHaveText([
        'Storch in Elsass',
      ]);
      await suggestions.do.useAll();
      await expect(title).toHaveValue(second);
      await expect(suggestions.locators.status).toHaveText(
        'Every suggestion is used.',
      );
      await suggestions.do.useTitle('Storch in Elsass');
      await expect(title).toHaveValue('Storch in Elsass');
      await suggestions.do.useTitle(second);
      await app.form.do.submit();

      const card = app.catalogue.card(second);
      await expect(card.locators.images).toBeVisible({
        timeout: PHOTO_ARRIVES,
      });
      await expect(card.locators.place).toHaveText('Elsass');
    } finally {
      await removeEntriesTitled(second);
    }
  });

  for (const { from, scrolled, height } of [
    { from: 'the top', scrolled: 0, height: 700 },
    // As high as the screen above an open keyboard, where the browser would anchor by itself.
    { from: 'the title', scrolled: 200, height: 450 },
  ]) {
    test(`leave the field being typed in where it is on a phone, scrolled to ${from}`, async ({
      on,
      page,
    }, testInfo) => {
      const app = on(page);
      const { suggestions } = app;
      const { title } = app.form.locators.inputs;
      await page.setViewportSize({ width: 360, height });
      const answer = Promise.withResolvers<void>();
      await answerSuggest(page, {
        when: answer.promise,
        json: {
          title: 'Kaiser Wilhelm II. 1913',
          other_titles: ['Reichsadler', 'Preußen 1913'],
          place: 'Berlin',
          tags: ['Silber', 'Kaiserreich', 'Preußen'],
          text: '5 MARK / 1913',
        },
      });
      await turnOnSuggestions(app, page);
      await app.catalogue.do.openEntryForm();
      await suggestions.do.choosePhoto(
        await itemPhoto(page, testInfo.outputPath('coin.png')),
      );
      await suggestions.do.suggest();
      await title.click();
      await page.keyboard.type('Fünf Mark');
      const top = async () => (await title.boundingBox())!.y;
      const unscrolled = await top();
      await app.form.do.scrollBy(scrolled);
      await expect.poll(top).toBeCloseTo(unscrolled - scrolled, 0);

      answer.resolve();
      await expect(suggestions.locators.buttons.useAll).toBeAttached();

      await expect.poll(top).toBeCloseTo(unscrolled - scrolled, 0);
      await page.keyboard.type(' 1913');
      await expect(title).toHaveValue('Fünf Mark 1913');
      await app.form.do.fill({ title: '' });
    });
  }

  test('stay off for another account on the same device', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await turnOnSuggestions(app, page);
    await app.catalogue.do.openEntryForm();
    await expect(app.suggestions.locators.buttons.suggest).toHaveCount(0);
    await expect(app.suggestions()).toBeVisible();

    await signInAsTheOther(page);
    await app.categories.do.open(SEED.other.category);

    await app.catalogue.do.openEntryForm();
    await expect(app.form.locators.inputs.title).toBeVisible();
    await expect(app.suggestions()).toHaveCount(0);
    await app.form.do.close();
    await app.account.do.open();
    await expect(app.account.locators.suggestions.toggle).not.toBeChecked();
  });

  test('take the tags of a similar entry on this device, sending no photo, while only the lookup is on', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const asked = await answerSuggest(page, { json: {} });
    await serveStandInModel(page);
    await turnOnLookup(app, page);
    const title = uniqueName('Gelbe Scheibe');
    // Colours no other spec photographs, as in lookup.spec.ts.
    const photo = await discPhoto(page, {
      path: testInfo.outputPath('yellow.png'),
      table: '#100030',
      disc: '#ffff00',
    });
    const suggestions = app.suggestions;
    try {
      const indexed = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname.endsWith(
            '/rest/v1/image_embeddings',
          ),
        { timeout: PHOTO_ARRIVES },
      );
      await app.catalogue.do.openEntryForm();
      await app.form.do.fill({ title });
      await app.form.do.addTag('Gelb');
      await suggestions.do.choosePhoto(photo);
      await app.form.do.submit();
      expect((await indexed).ok()).toBe(true);

      await app.catalogue.do.openEntryForm();
      await suggestions.do.choosePhoto(photo);
      await expect(suggestions()).toContainText('the photo is not sent');
      await suggestions.do.suggest();

      await expect(suggestions.locators.chips.tags).toContainText(['Gelb'], {
        timeout: PHOTO_ARRIVES,
      });
      expect(asked).toEqual([]);
    } finally {
      await removeEntriesTitled(title);
    }
  });
});

test.describe('the daily quota for suggestions', () => {
  // An hour ahead of UTC in winter and two in summer, so midnight UTC reads 01:00 or 02:00 there.
  test.use({ timezoneId: 'Europe/Berlin' });

  test('once used up, says so before any press and until when, sends nothing, and leaves the form usable', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const { suggestions } = app;
    const asked = await answerSuggest(page, { json: {} });
    await answerSuggestionsLeft(page, { account_left: 0, everyone_left: 0 });
    await app.categories.do.open(SEED.suggestionCategory);
    await turnOnSuggestions(app, page);

    await app.catalogue.do.openEntryForm();
    await expect(suggestions.locators.spent).toBeVisible();
    await suggestions.do.choosePhoto(
      await itemPhoto(page, testInfo.outputPath('coin.png')),
    );

    await expect(suggestions.locators.spent).toContainText(
      'You have asked for suggestions for 100 photos today',
    );
    await expect(suggestions.locators.spent).toContainText(
      /Until 0[12]:00, no photo is analysed/,
    );
    const { suggest } = suggestions.locators.buttons;
    await expect(suggest).toHaveAttribute('aria-disabled', 'true');
    await expect(suggest).toHaveAccessibleDescription(/no photo is analysed/);
    await expectNoSeriousA11yViolations(page, testInfo);
    // Forced, as Playwright waits for a button that says it is disabled.
    await suggest.click({ force: true });
    await suggest.press('Enter');
    await expect(suggest).toBeFocused();

    await expect(suggestions.locators.status).toBeEmpty();
    expect(asked).toEqual([]);
    await app.form.do.fill({ title: 'Von Hand' });
    await expect(app.form.locators.buttons.submit).toBeEnabled();
    await suggestions.do.removePhoto();
    await expect(app.form.locators.attachedPhoto).toHaveCount(0);
  });

  test('shows how many are left in the form and the menu, the smaller number of the two', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await answerSuggestionsLeft(page, { account_left: 87, everyone_left: 87 });
    await app.categories.do.open(SEED.suggestionCategory);
    await turnOnSuggestions(app, page);
    await app.catalogue.do.openEntryForm();
    await expect(app.suggestions.locators.quota).toHaveText(
      'Suggestions for 87 of 100 photos left today.',
    );
    await app.form.do.close();

    await answerSuggestionsLeft(page, { account_left: 87, everyone_left: 12 });
    await app.account.do.open();

    await expect(app.account.locators.suggestions.quota).toHaveText(
      '12 of 600 photos left today for all accounts together.',
    );
  });
});

// Not the quiet console: the browser logs every refused request itself.
noisyTest(
  'a quota the function finds used up is remembered in this tab, and nothing is asked again',
  async ({ on, page }, testInfo) => {
    const app = on(page);
    const { suggestions } = app;
    const photo = await itemPhoto(page, testInfo.outputPath('coin.png'));
    const asked = await answerSuggest(page, {
      status: 429,
      json: { error: 'project_limit' },
    });
    await answerSuggestionsLeft(page, { account_left: 87, everyone_left: 87 });
    await app.categories.do.open(SEED.suggestionCategory);
    await turnOnSuggestions(app, page);
    await app.catalogue.do.openEntryForm();
    await suggestions.do.choosePhoto(photo);

    await suggestions.do.suggest();

    await expect(suggestions.locators.spent).toContainText(
      'suggestions for all accounts',
    );
    await expect(suggestions.locators.failures).toHaveCount(0);
    expect(asked).toEqual(['POST']);

    await page.reload();
    await app.catalogue.do.openEntryForm();
    await suggestions.do.choosePhoto(photo);
    await expect(suggestions.locators.spent).toBeVisible();
    await suggestions.locators.buttons.suggest.click({ force: true });

    await expect(suggestions.locators.status).toBeEmpty();
    expect(asked).toEqual(['POST']);
  },
);
