import { expect, test } from './test';

import { expectLabelsToFit } from '../labelsFit';
import { removeCategoryNamed } from './cleanup';
import { itemPhoto, PHOTO_ARRIVES, uniqueName } from './helpers';
import { turnOnLookup } from './lookupModel';

// German has the longest labels, on the narrowest phone in common use (a Galaxy S24's 360 CSS px).
test.use({ locale: 'de-DE', viewport: { width: 360, height: 780 } });

test.describe.configure({ timeout: 120_000 });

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
    await page.keyboard.press('Escape');

    await app.account.do.open();
    await app.account.do.toggleBackgroundRemoval();
    await expectLabelsToFit(page);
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
});
