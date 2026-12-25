import { type Locator } from '@playwright/test';

import { expect, test } from './test';

import { expectLabelsToFit } from '../labelsFit';
import { removeCategoryNamed } from './cleanup';
import { itemPhoto, PHOTO_ARRIVES, uniqueName } from './helpers';
import { turnOnLookup } from './lookupModel';
import {
  answerSuggest,
  keepSwitchInPage,
  turnOnSuggestions,
} from './suggestionStubs';

// German has the longest labels, on the narrowest phone in common use (a Galaxy S24's 360 CSS px).
test.use({ locale: 'de-DE', viewport: { width: 360, height: 780 } });

test.describe.configure({ timeout: 120_000 });

/** Where a field's text begins, which its padding decides. */
const textStartOf = (field: Locator) =>
  field.evaluate(
    (element) =>
      element.getBoundingClientRect().left +
      parseFloat(getComputedStyle(element).paddingLeft),
  );

const boxOf = async (element: Locator) => (await element.boundingBox())!;

test.describe('on a phone, in German, every label fits its button', () => {
  let collection = '';

  test.beforeEach(async ({ on, page }) => {
    collection = uniqueName('E2E Beschriftung');
    await on(page).categories.do.load();
    await on(page).categories.do.create(collection);
  });

  test.afterEach(async () => {
    await removeCategoryNamed(collection);
  });

  test('around the catalogue: menus, forms and dialogs', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.catalogue.do.addEntry(uniqueName('Beschriftung'));
    await expectLabelsToFit(page);

    await app.categories.do.openPanel();
    await expectLabelsToFit(page);
    await page.keyboard.press('Escape');

    await app.catalogue.do.openEntryForm();
    await expectLabelsToFit(page);
    const { title, description, place, tags } = app.form.locators.inputs;
    const textStarts = await Promise.all(
      [title, description, place, tags].map(textStartOf),
    );
    expect(new Set(textStarts).size).toBe(1);
    const [cancel, submit] = [
      await boxOf(app.form.locators.buttons.cancel),
      await boxOf(app.form.locators.buttons.submit),
    ];
    expect(cancel.y).toBe(submit.y);
    expect(cancel.height).toBe(submit.height);
    await app.form.do.cancel();

    await app.account.do.open();
    await app.account.do.toggleBackgroundRemoval();
    await expectLabelsToFit(page);
    await page.setViewportSize({ width: 320, height: 780 });
    await expectLabelsToFit(page);
    await page.setViewportSize({ width: 360, height: 780 });
    await app.account.do.close();

    await turnOnLookup(app, page);
    await app.catalogue.do.openLookup();
    await expectLabelsToFit(page);
    await app.lookup.do.close();

    await app.help.do.openByKeyboard();
    await expectLabelsToFit(page);
  });

  test('in each panel of the photo edits', async ({ on, page }, testInfo) => {
    const app = on(page);
    const viewer = app.viewer;
    const title = uniqueName('Beschriftung');
    const photo = await itemPhoto(page, testInfo.outputPath('labels.png'));
    await app.catalogue.do.addEntry(title);
    const card = app.catalogue.card(title);
    await card.do.uploadPhoto(photo);
    await expect(card.locators.images).toHaveCount(1, {
      timeout: PHOTO_ARRIVES,
    });
    await card.do.openImage();
    await expect(viewer.locators.photo).toBeVisible();

    await viewer.do.openEdits();
    await expectLabelsToFit(page);

    await viewer.do.rotate();
    await expectLabelsToFit(page);
    await viewer.do.cancelRotation();

    await viewer.do.cropByHand();
    await expectLabelsToFit(page);
    await viewer.do.cancelCropByHand();

    await viewer.do.adjust();
    await viewer.do.setAdjustment('brightness', 120);
    await expectLabelsToFit(page);
    await viewer.do.applyAdjustment();

    await expect(viewer.locators.session.undo).toBeEnabled();
    await expectLabelsToFit(page);
  });

  test('in the suggestions for a new and an existing entry', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const { suggestions } = app;
    const title = uniqueName('Beschriftung');
    const photo = await itemPhoto(page, testInfo.outputPath('labels.png'));
    await keepSwitchInPage(page);
    await answerSuggest(page, {
      json: {
        title: 'Kaiser Wilhelm II.',
        other_titles: ['Reichsadler'],
        place: 'Berlin',
        tags: ['Silber', 'Kaiserreich'],
        text: '5 MARK / 1913',
      },
    });
    await turnOnSuggestions(app, page);
    await app.catalogue.do.openEntryForm();
    await suggestions.do.choosePhoto(photo);
    await expect(suggestions.locators.buttons.suggest).toHaveText(
      'KI-Vorschläge',
    );
    await expectLabelsToFit(page);
    const { buttons, storedPhoto } = suggestions.locators;
    const [ask, remove] = [
      await boxOf(buttons.suggest),
      await boxOf(buttons.removePhoto),
    ];
    expect(remove.x).toBeGreaterThan(ask.x + ask.width);
    expect(remove.y).toBe(ask.y);
    await page.setViewportSize({ width: 320, height: 780 });
    await expectLabelsToFit(page);
    await app.form.do.close();
    await app.confirm.do.accept();

    await app.catalogue.do.addEntry(title);
    const card = app.catalogue.card(title);
    await card.do.uploadPhoto(photo);
    await expect(card.locators.images).toHaveCount(1, {
      timeout: PHOTO_ARRIVES,
    });
    await card.do.edit();
    // A small button right beside the photo it is about, still high enough to tap.
    await page.setViewportSize({ width: 360, height: 780 });
    const [shown, beside, panel] = [
      await boxOf(storedPhoto),
      await boxOf(buttons.suggest),
      await boxOf(suggestions()),
    ];
    expect(beside.x).toBeGreaterThan(shown.x + shown.width);
    expect(beside.y).toBeLessThan(shown.y + shown.height);
    expect(beside.height).toBeGreaterThanOrEqual(44);
    expect(beside.width).toBeLessThan(panel.width * 0.6);
    await suggestions.do.suggest();
    await expect(suggestions.locators.buttons.useAll).toHaveText(
      'Nur Neues übernehmen',
    );
    await expectLabelsToFit(page);
    await suggestions.do.useTitle('Reichsadler');
    await expect(suggestions.locators.chips.previousTitle).toHaveText(
      `${title} (wie bisher)`,
    );
    await expectLabelsToFit(page);
  });
});
