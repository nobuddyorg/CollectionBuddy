import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { type Page } from '@playwright/test';

import { expect, test } from './test';

import { expectNoSeriousA11yViolations } from '../axe';
import { removeEntriesTitled } from './cleanup';
import { SEED } from './fixtures';
import { discPhoto, uniqueName } from './helpers';
import type { PageTree } from '../pages';

// The lookup runs for real, in the photo worker and against the database; only the 24 MB model is swapped for a stand-in.
test.use({ locale: 'en-GB' });

test.describe.configure({ timeout: 120_000 });
const ARRIVES = 45_000;

const MODEL = '**/models/dinov2-small-int8.onnx';
// DINOv2's input and output, its fingerprint the photo's mean colour: built with onnx.helper (GlobalAveragePool, MatMul).
const MEAN_COLOUR_MODEL = readFileSync(
  resolve(process.cwd(), 'e2e/fixtures/mean-colour.onnx'),
);
// Colours no other spec photographs, so to the stand-in no other stored photo looks like either.
const KNOWN = { table: '#f2f2f2', disc: '#1e50ff' };
const UNKNOWN = { table: '#00c040', disc: '#000000' };
const UNINDEXED = { table: '#c00000', disc: '#ffffff' };

async function serveStandInModel(page: Page) {
  await page.context().route(MODEL, (route) =>
    route.fulfill({
      body: MEAN_COLOUR_MODEL,
      contentType: 'application/octet-stream',
    }),
  );
}

async function turnOnLookup(app: PageTree, page: Page) {
  await app.account.do.open();
  await app.account.do.toggleLookup();
  await expect(app.account.locators.lookup.toggle).toBeChecked();
  await page.keyboard.press('Escape');
}

/** Every upload to Storage while the page is open: a lookup must make none. */
function storageUploads(page: Page): string[] {
  const uploads: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    // Signing a match's thumbnail is a POST too, but uploads nothing.
    if (
      request.method() !== 'GET' &&
      pathname.startsWith('/storage/v1/object/') &&
      !pathname.startsWith('/storage/v1/object/sign/')
    )
      uploads.push(request.url());
  });
  return uploads;
}

test.describe('photo lookup', () => {
  test.beforeEach(async ({ on, page }) => {
    await on(page).categories.do.open(SEED.lookupCategory);
  });

  test('is off by default: no lookup is offered, and nothing of it loads', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const fetched: string[] = [];
    page.context().on('request', (request) => {
      if (/\/models\/|ort-wasm/.test(request.url()))
        fetched.push(request.url());
    });

    await expect(app.catalogue.locators.inputs.search).toBeVisible();
    await expect(app.catalogue.locators.buttons.openLookup).toHaveCount(0);
    await app.account.do.open();
    await expect(app.account.locators.lookup.toggle).not.toBeChecked();
    await expect(app.account.locators.lookup.download).toHaveCount(0);
    expect(fetched).toEqual([]);
  });

  test('is reached, used and closed by keyboard alone', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await turnOnLookup(app, page);
    const open = app.catalogue.locators.buttons.openLookup;

    await app.catalogue.locators.inputs.search.focus();
    await page.keyboard.press('Tab');
    await expect(open).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(app.lookup()).toBeVisible();

    // The dialog traps focus, so Tab cycles through it and reaches Choose photo.
    const choose = app.lookup.locators.fileInput;
    await expect
      .poll(
        async () => {
          await page.keyboard.press('Tab');
          return choose.evaluate((input) => input === document.activeElement);
        },
        { intervals: [0], timeout: 5_000 },
      )
      .toBe(true);

    await page.keyboard.press('Escape');
    await expect(app.lookup()).toHaveCount(0);
    await expect(open).toBeFocused();
  });

  test('finds an entry by a photo of it without uploading the photo, and opens it', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    await serveStandInModel(page);
    await turnOnLookup(app, page);
    const title = uniqueName('Blaue Scheibe');
    const photo = await discPhoto(page, {
      path: testInfo.outputPath('known.png'),
      ...KNOWN,
    });
    try {
      await app.catalogue.do.addEntry(title);
      const card = app.catalogue.card(title);
      await card.do.uploadPhoto(photo);
      await expect(card.locators.images).toBeVisible({ timeout: ARRIVES });
      const uploads = storageUploads(page);

      const lookup = app.lookup;
      // The upload indexes its photo in the background, so the first lookup may come before the fingerprint is stored.
      await expect(async () => {
        await app.catalogue.do.openLookup();
        await lookup.do.choosePhoto(photo);
        await expect(lookup.locators.result).toHaveAttribute(
          'data-result',
          'strong',
          { timeout: ARRIVES },
        );
        await expect(lookup.locators.matchTitles.first()).toHaveText(title);
      }).toPass({ timeout: ARRIVES, intervals: [1_000] });
      await expect(lookup.locators.result).toHaveText(
        'Looks like one you have',
      );
      await expectNoSeriousA11yViolations(page, testInfo);
      expect(uploads).toEqual([]);

      await lookup.do.open(title);

      await expect(lookup()).toHaveCount(0);
      await expect(app.catalogue.locators.inputs.search).toHaveValue(title);
      await expect(app.catalogue.locators.cards).toHaveCount(1);
      await expect(card()).toBeVisible();
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('says when nothing looks like the photo, and adds it as a new entry with that photo', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    await serveStandInModel(page);
    await turnOnLookup(app, page);
    const title = uniqueName('Grüne Scheibe');
    const photo = await discPhoto(page, {
      path: testInfo.outputPath('unknown.png'),
      ...UNKNOWN,
    });
    try {
      await app.catalogue.do.openLookup();
      await app.lookup.do.choosePhoto(photo);

      await expect(app.lookup.locators.result).toHaveAttribute(
        'data-result',
        'nothing',
        { timeout: ARRIVES },
      );
      await expect(app.lookup.locators.result).toHaveText(
        'Nothing like this in your collection',
      );
      await expect(app.lookup.locators.matches).toHaveCount(0);

      await app.lookup.do.addAsNewEntry();

      await expect(app.form.locators.attachedPhoto).toBeVisible();
      await app.form.do.fill({ title });
      await app.form.do.submit();
      const card = app.catalogue.card(title);
      await expect(card.locators.images).toBeVisible({ timeout: ARRIVES });
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('counts the photos not indexed yet and indexes them on request', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    await serveStandInModel(page);
    const title = uniqueName('Ohne Fingerabdruck');
    const photo = await discPhoto(page, {
      path: testInfo.outputPath('unindexed.png'),
      ...UNINDEXED,
    });
    try {
      // Uploaded with the lookup off: stored without a fingerprint, as before the feature.
      await app.catalogue.do.addEntry(title);
      const card = app.catalogue.card(title);
      await card.do.uploadPhoto(photo);
      await expect(card.locators.images).toBeVisible({ timeout: ARRIVES });
      await turnOnLookup(app, page);

      await app.catalogue.do.openLookup();
      await expect(app.lookup.locators.indexCount).toHaveText(
        /not indexed yet/,
      );
      await app.lookup.do.indexNow();

      await expect(app.lookup.locators.indexOutcome).toHaveText(/indexed\./, {
        timeout: ARRIVES,
      });
      await app.lookup.do.choosePhoto(photo);
      await expect(app.lookup.locators.result).toHaveAttribute(
        'data-result',
        'strong',
        { timeout: ARRIVES },
      );
      await expect(app.lookup.locators.matchTitles.first()).toHaveText(title);
    } finally {
      await removeEntriesTitled(title);
    }
  });
});
