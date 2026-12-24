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
  { status = 200, json }: { status?: number; json: unknown },
) {
  const asked: string[] = [];
  await page.route(FUNCTION, async (route) => {
    asked.push(route.request().method());
    await route.fulfill({
      status,
      json,
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  return asked;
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

      await suggestions.do.useTitle();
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
      await app.form.do.submit();

      const card = app.catalogue.card(title);
      await expect(card.locators.images).toBeVisible({
        timeout: PHOTO_ARRIVES,
      });
      await expect(card.locators.place).toHaveText('Berlin');
      await expect(card.locators.tags).toHaveText(['Kaiserreich', 'Silber']);
      await expect(card.locators.description).toHaveText('5 MARK / 1913');
    } finally {
      await removeEntriesTitled(title);
    }
  });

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

// Not the quiet console: the browser logs every refused request itself.
noisyTest(
  'a spent daily limit is said in the form, which stays usable',
  async ({ on, page }, testInfo) => {
    const app = on(page);
    await app.categories.do.open(SEED.suggestionCategory);
    await answerSuggest(page, {
      status: 429,
      json: { error: 'account_limit' },
    });
    await turnOnSuggestions(app, page);
    await app.catalogue.do.openEntryForm();
    await app.suggestions.do.choosePhoto(
      await itemPhoto(page, testInfo.outputPath('coin.png')),
    );

    await app.suggestions.do.suggest();

    await expect(app.suggestions.locators.failures).toHaveText(
      'You have reached your daily limit for suggestions. You can ask again tomorrow.',
    );
    await app.form.do.fill({ title: 'Von Hand' });
    await expect(app.form.locators.buttons.submit).toBeEnabled();
    await app.suggestions.do.removePhoto();
    await expect(app.form.locators.attachedPhoto).toHaveCount(0);
  },
);
