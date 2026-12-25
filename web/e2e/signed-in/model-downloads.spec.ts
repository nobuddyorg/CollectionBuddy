import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { type Page } from '@playwright/test';

import { test as tolerantTest } from '../fixture';
import { expect, test } from './test';

import { SEED } from './fixtures';
import type { PageTree } from '../pages';

test.use({ locale: 'en-GB' });
tolerantTest.use({ locale: 'en-GB' });

// Any model will do: these tests download it and look it up, and never run it.
const STAND_IN = readFileSync(
  resolve(process.cwd(), 'e2e/fixtures/red-channel.onnx'),
);

/** Every request for a model, served from the stand-in. */
async function serveStandInModels(page: Page): Promise<string[]> {
  const requests: string[] = [];
  await page.context().route('**/models/*.onnx', (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      body: STAND_IN,
      contentType: 'application/octet-stream',
    });
  });
  return requests;
}

/** What a release does to a page still open: its files leave the server, and the new service worker drops them here. */
async function releaseNewVersion(page: Page) {
  await page
    .context()
    .route('**/_next/static/**', (route) => route.fulfill({ status: 404 }));
  await page.evaluate(async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith('collectionbuddy-'))
        .map((name) => caches.delete(name)),
    );
  });
}

async function downloadBothModels(app: PageTree) {
  await app.account.do.open();
  await app.account.do.toggleBackgroundRemoval();
  await app.account.do.downloadModel();
  await app.account.do.toggleLookup();
  await app.account.do.downloadLookupModel();
  await expectBothDownloaded(app);
}

async function expectBothDownloaded(app: PageTree) {
  const { backgroundRemoval, lookup } = app.account.locators;
  for (const model of [backgroundRemoval, lookup]) {
    await expect(model.progress).toHaveAccessibleName('Model downloaded');
    await expect(model.download).toHaveCount(0);
  }
}

test.describe('the on-device models in the account menu', () => {
  // The ready state lives in page memory; the models themselves live in Cache Storage, which a reload keeps.
  test('are still known to be downloaded after a reload', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.categories.do.open(SEED.cutoutCategory);
    const requests = await serveStandInModels(page);
    await downloadBothModels(app);

    await page.reload();
    await app.account.do.open();

    await expectBothDownloaded(app);
    expect(requests).toHaveLength(2);
  });

  // Not './test': the browser logs every file the release took away, down to the menu's prefetched privacy page.
  tolerantTest(
    'are still known to be downloaded on a page a new version was released under',
    async ({ on, page }) => {
      const app = on(page);
      await app.categories.do.open(SEED.cutoutCategory);
      const requests = await serveStandInModels(page);
      await downloadBothModels(app);
      await page.reload();
      await expect(app.account.locators.buttons.open).toBeVisible();

      await releaseNewVersion(page);
      await app.account.do.open();

      await expectBothDownloaded(app);
      expect(requests).toHaveLength(2);
    },
  );
});
