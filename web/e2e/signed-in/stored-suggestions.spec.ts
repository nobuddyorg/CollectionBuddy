import { type Page } from '@playwright/test';

import { expect, test } from './test';

import { expectNoSeriousA11yViolations } from '../axe';
import { removeEntriesTitled } from './cleanup';
import { fileEntry } from './collectors';
import { SEED } from './fixtures';
import {
  answerGeocoder,
  discPhoto,
  itemPhoto,
  photonFeature,
  PHOTO_ARRIVES,
  uniqueName,
} from './helpers';
import { serveStandInModel, turnOnLookup } from './lookupModel';
import { apiAs, context, ownedCategoryId } from './rls/helpers';
import {
  answerSuggest,
  keepSwitchInPage,
  turnOnSuggestions,
} from './suggestionStubs';

/** An entry of the seeded collector's, as if made some time ago. */
async function existingEntry(fields: {
  title: string;
  place?: string;
  tags?: string[];
}) {
  const { token, userId } = context();
  const categoryId = await ownedCategoryId({
    token,
    userId,
    name: SEED.storedSuggestionCategory,
  });
  await fileEntry(apiAs(token), {
    categoryId,
    fields: { user_id: userId, ...fields },
  });
}

/** The stored photos the page downloads as bytes; a card shows them by signed URL instead. */
function downloadedPhotos(page: Page): string[] {
  const paths: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    const isDownload =
      request.method() === 'GET' &&
      /\/storage\/v1\/object\/(authenticated\/)?item-images\//.test(pathname);
    if (isDownload) paths.push(pathname);
  });
  return paths;
}

test.use({ locale: 'en-GB' });

test.describe.configure({ timeout: 120_000 });

test.describe('suggestions for an entry that exists', () => {
  test.beforeEach(async ({ page }) => {
    await keepSwitchInPage(page);
  });

  test('come from the stored photo chosen, are sent only when asked for, and replace nothing unasked', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const { suggestions } = app;
    const title = uniqueName('Fünf Mark');
    await answerGeocoder(page, [photonFeature('Berlin', [13.405, 52.52])]);
    const asked = await answerSuggest(page, {
      json: {
        title: 'Kaiser Wilhelm II.',
        other_titles: [],
        place: 'Berlin',
        tags: ['Silber', 'Kaiserreich'],
        text: '5 MARK / 1913',
      },
    });
    const downloaded = downloadedPhotos(page);
    try {
      await existingEntry({ title, place: 'Potsdam', tags: ['Silber'] });
      await app.categories.do.open(SEED.storedSuggestionCategory);
      await turnOnSuggestions(app, page);
      const card = app.catalogue.card(title);
      await card.do.edit();
      await expect(app.form.locators.inputs.title).toHaveValue(title);
      // Without a photo there is nothing to read.
      await expect(suggestions()).toHaveCount(0);
      await app.form.do.cancel();
      await card.do.uploadPhoto([
        await itemPhoto(page, testInfo.outputPath('front.png')),
        await discPhoto(page, {
          path: testInfo.outputPath('back.png'),
          table: '#303030',
          disc: '#ffcc00',
        }),
      ]);
      await expect(card.locators.images).toHaveCount(2, {
        timeout: PHOTO_ARRIVES,
      });

      await card.do.edit();
      await expect(suggestions.locators.photoChoices).toHaveCount(2);
      await expect(suggestions.locators.photoChoices.first()).toBeChecked();
      await expect(suggestions.locators.buttons.suggest).toHaveAccessibleName(
        'AI suggestions',
      );
      await expect(suggestions.locators.buttons.removePhoto).toHaveCount(0);
      const { height, width } =
        (await suggestions.locators.buttons.suggest.boundingBox())!;
      expect(height).toBeGreaterThanOrEqual(44);
      expect(width).toBeLessThan(220);
      // The chip fades in, and axe reads a colour halfway as too faint.
      await expect(app.form.tag('Silber')).toHaveCSS('opacity', '1');
      await expectNoSeriousA11yViolations(page, testInfo);
      expect(downloaded).toEqual([]);
      expect(asked).toEqual([]);

      await suggestions.do.suggest();
      await expect(suggestions.locators.status).toHaveText(/^4 suggestions/);
      await suggestions.do.chooseStoredPhoto(2);
      await expect(suggestions.locators.status).toBeEmpty();
      expect(asked).toEqual(['POST']);
      await suggestions.do.suggest();
      await expect(suggestions.locators.status).toHaveText(/^4 suggestions/);
      expect(asked).toEqual(['POST', 'POST']);
      expect(new Set(downloaded).size).toBe(2);
      const { names, places, adds, chips } = suggestions.locators;
      await expect(names).toHaveAccessibleName('Replace title');
      await expect(names).toHaveAccessibleDescription(`Now: ${title}`);
      await expect(chips.titles).toHaveAccessibleName(
        'Replace title: Kaiser Wilhelm II.',
      );
      await expect(places).toContainText('Now: Potsdam');
      await expect(adds).toContainText('Tag: Kaiserreich (new)');
      await expectNoSeriousA11yViolations(page, testInfo);

      const { inputs } = app.form.locators;
      await suggestions.do.useTitle('Kaiser Wilhelm II.');
      await expect(inputs.title).toHaveValue('Kaiser Wilhelm II.');
      await expect(names).toHaveAccessibleDescription(
        'Now: Kaiser Wilhelm II.',
      );
      await expect(suggestions.locators.status).toHaveText(/^3 suggestions/);
      await expect(chips.previousTitle).toHaveAccessibleName(
        `Replace title: ${title} (as before)`,
      );
      await suggestions.do.goBackToTitle();
      await expect(inputs.title).toHaveValue(title);
      await expect(suggestions.locators.status).toHaveText(/^4 suggestions/);

      await expect(suggestions.locators.buttons.useAll).toHaveText(
        'Add only what is new',
      );
      await suggestions.do.useAll();
      await expect(inputs.description).toHaveValue('5 MARK / 1913');
      await expect(app.form.tag('Kaiserreich')).toBeVisible();
      await expect(inputs.title).toHaveValue(title);
      await expect(inputs.place).toHaveValue('Potsdam');
      await expect(suggestions.locators.status).toHaveText(
        '2 suggestions that would replace something in the entry.',
      );
      await suggestions.do.usePlace('Berlin');
      await expect(inputs.place).toHaveValue('Berlin');
      await suggestions.do.goBackToPlace();
      await expect(inputs.place).toHaveValue('Potsdam');
      await suggestions.do.usePlace('Berlin');
      await app.form.do.submit();

      await expect(card.locators.place).toHaveText('Berlin');
      await expect(card.locators.tags).toHaveText(['Kaiserreich', 'Silber']);
      await expect(card.locators.description).toHaveText('5 MARK / 1913');
      await expect(card.locators.images).toHaveCount(2);

      // What the entry has already is not on offer, and the form says why.
      await card.do.edit();
      await suggestions.do.suggest();
      await expect(suggestions.locators.status).toContainText(
        'The entry already has the suggested place.',
      );
      await expect(places).toHaveCount(0);
      await app.form.do.cancel();
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('take the tags of another entry on this device, not counting the entry itself', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const { suggestions } = app;
    const asked = await answerSuggest(page, { json: {} });
    await serveStandInModel(page);
    const own = uniqueName('Violette Scheibe');
    const other = uniqueName('Zweite Scheibe');
    // Colours no other spec photographs, as in lookup.spec.ts.
    const photo = await discPhoto(page, {
      path: testInfo.outputPath('violet.png'),
      table: '#003010',
      disc: '#c000ff',
    });
    try {
      await existingEntry({ title: own });
      await existingEntry({ title: other, tags: ['Violett'] });
      await app.categories.do.open(SEED.storedSuggestionCategory);
      await turnOnLookup(app, page);
      for (const title of [own, other]) {
        const indexed = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname.endsWith(
              '/rest/v1/image_embeddings',
            ),
          { timeout: PHOTO_ARRIVES },
        );
        await app.catalogue.card(title).do.uploadPhoto(photo);
        expect((await indexed).ok()).toBe(true);
      }

      await app.catalogue.card(own).do.edit();
      await expect(suggestions.locators.storedPhoto).toBeVisible();
      await expect(suggestions.locators.buttons.suggest).toHaveAccessibleName(
        'Suggest',
      );
      await suggestions.do.suggest();

      // Were it its own look-alike, the two nearest would have to share the tag.
      await expect(suggestions.locators.chips.tags).toContainText(['Violett'], {
        timeout: PHOTO_ARRIVES,
      });
      expect(asked).toEqual([]);
    } finally {
      await removeEntriesTitled(own);
      await removeEntriesTitled(other);
    }
  });
});
