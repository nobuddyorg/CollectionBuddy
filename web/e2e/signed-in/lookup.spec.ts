import { type Page } from '@playwright/test';

import { expect, test as base } from './test';

import { expectNoSeriousA11yViolations } from '../axe';
import {
  browserState,
  ensureUser,
  mintSession,
  reseedSingle,
} from './collectors';
import { SEED } from './fixtures';
import { discPhoto, uniqueName } from './helpers';
import { serveStandInModel, turnOnLookup } from './lookupModel';

// A collector of its own per parallel slot, emptied first: another spec's photo could vanish while it is indexed.
const test = base.extend({
  storageState: async ({ baseURL }, provide, testInfo) => {
    const email = `e2e-lookup-${testInfo.parallelIndex}@collectionbuddy.test`;
    const { password, category, item: title } = SEED.lookup;
    const userId = await ensureUser(email, password);
    const session = await mintSession(email, password);
    await reseedSingle(session.client, {
      userId,
      category,
      title,
      place: 'Bremen',
    });
    await provide(browserState(new URL(baseURL!).origin, session));
  },
});

test.use({ locale: 'en-GB' });

test.describe.configure({ timeout: 120_000 });
const ARRIVES = 45_000;

// Far apart, so to the stand-in no photo looks like another; UNKNOWN is one hue, so a closer crop looks no different.
const KNOWN = { table: '#f2f2f2', disc: '#1e50ff' };
const UNKNOWN = { table: '#008028', disc: '#00ff50' };
const UNINDEXED = { table: '#c00000', disc: '#ffffff' };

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
    await on(page).categories.do.open(SEED.lookup.category);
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

  test('fills a phone’s screen, so more matches fit; on a laptop it stays a panel', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await turnOnLookup(app, page);
    const lookup = app.lookup;

    await page.setViewportSize({ width: 360, height: 740 });
    await app.catalogue.do.openLookup();
    expect(await lookup.locators.panel.boundingBox()).toEqual({
      x: 0,
      y: 0,
      width: 360,
      height: 740,
    });
    await lookup.do.close();

    await page.setViewportSize({ width: 1280, height: 800 });
    await app.catalogue.do.openLookup();
    const panel = (await lookup.locators.panel.boundingBox())!;
    expect(panel.width).toBeLessThan(1280);
    expect(panel.y).toBeGreaterThan(0);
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
    await app.catalogue.do.addEntry(title);
    const card = app.catalogue.card(title);
    // The upload indexes its photo in the background, so the lookup waits for the stored fingerprint.
    const indexed = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.endsWith('/rest/v1/image_embeddings'),
      { timeout: ARRIVES },
    );
    await card.do.uploadPhoto(photo);
    await expect(card.locators.images).toBeVisible({ timeout: ARRIVES });
    expect((await indexed).ok()).toBe(true);
    const uploads = storageUploads(page);

    const lookup = app.lookup;
    await app.catalogue.do.openLookup();
    await lookup.do.choosePhoto(photo);
    await expect(lookup.locators.result).toHaveAttribute(
      'data-result',
      'strong',
      { timeout: ARRIVES },
    );
    await expect(lookup.locators.matchTitles.first()).toHaveText(title);
    await expect(lookup.locators.result).toHaveText('Looks like one you have');
    await expectNoSeriousA11yViolations(page, testInfo);
    expect(uploads).toEqual([]);

    await lookup.do.open(title);

    await expect(lookup()).toHaveCount(0);
    await expect(app.catalogue.locators.inputs.search).toHaveValue(title);
    await expect(app.catalogue.locators.cards).toHaveCount(1);
    await expect(card()).toBeVisible();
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
  });

  test('counts the photos not indexed yet, says so with an answer, and indexes them on request', async ({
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
    // Uploaded with the lookup off: stored without a fingerprint, as before the feature.
    await app.catalogue.do.addEntry(title);
    const card = app.catalogue.card(title);
    await card.do.uploadPhoto(photo);
    await expect(card.locators.images).toBeVisible({ timeout: ARRIVES });
    await turnOnLookup(app, page);

    await app.catalogue.do.openLookup();
    await expect(app.lookup.locators.indexCount).toHaveText(/not indexed yet/);
    await app.lookup.do.choosePhoto(photo);
    await expect(app.lookup.locators.unindexed).toHaveText(/not indexed yet/, {
      timeout: ARRIVES,
    });
    await app.lookup.do.again();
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
  });
});
