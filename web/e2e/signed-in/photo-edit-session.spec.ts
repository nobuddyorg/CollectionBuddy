import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './test';

import { removeCategoryNamed } from './cleanup';
import { itemPhoto, PHOTO_ARRIVES, uniqueName } from './helpers';
import { context, seededEntryId, storedObjects } from './rls/helpers';
import type { PageTree } from '../pages';

// Every edit runs for real in the photo worker; only background removal's 87 MB model is swapped for a stand-in.
test.use({ locale: 'en-GB' });

test.describe.configure({ timeout: 120_000 });

const MODEL = '**/models/isnet-general-use-fp16.onnx';
// ISNet's input and output, predicting just the photo's red channel: the red disc is the item.
const RED_CHANNEL_MODEL = readFileSync(
  resolve(process.cwd(), 'e2e/fixtures/red-channel.onnx'),
);

/** The shown photo as drawn: its size, and how opaque its top-left corner is. */
async function shapeOf(photo: Locator) {
  return photo.evaluate(async (element: HTMLImageElement) => {
    await element.decode();
    const canvas = document.createElement('canvas');
    canvas.width = element.naturalWidth;
    canvas.height = element.naturalHeight;
    const drawing = canvas.getContext('2d')!;
    drawing.drawImage(element, 0, 0);
    return {
      width: element.naturalWidth,
      height: element.naturalHeight,
      corner: drawing.getImageData(0, 0, 1, 1).data[3],
    };
  });
}

/** What the collector stored under one entry, both sizes of each photo. */
async function objectsOf(title: string) {
  const { token, userId } = context();
  const itemId = await seededEntryId({ token, ownerId: userId, title });
  const objects = await storedObjects(token, `${userId}/${itemId}`);
  return objects.map((object) => object.name);
}

/** Every photo upload the page sends from now on: a signed URL or a download is none. */
function countUploads(page: Page): { count: () => number } {
  let uploads = 0;
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (
      request.method() === 'POST' &&
      pathname.startsWith('/storage/v1/object/') &&
      !pathname.startsWith('/storage/v1/object/sign/')
    ) {
      uploads += 1;
    }
  });
  return { count: () => uploads };
}

/** A new entry with one photo, opened full size. */
async function openedPhoto(
  app: PageTree,
  { title, photo }: { title: string; photo: string },
) {
  await app.catalogue.do.addEntry(title);
  const card = app.catalogue.card(title);
  await card.do.uploadPhoto(photo);
  await expect(card.locators.images).toHaveCount(1, { timeout: PHOTO_ARRIVES });
  await card.do.openImage();
  await expect(app.viewer.locators.photo).toBeVisible();
}

test.describe('an edit session on a stored photo', () => {
  // A collection of its own: a save replaces the photo's objects, which another spec's page on a shared one may still be signing.
  let collection = '';

  test.beforeEach(async ({ on, page }) => {
    collection = uniqueName('E2E Sitzung');
    await on(page).categories.do.load();
    await on(page).categories.do.create(collection);
  });

  test.afterEach(async () => {
    await removeCategoryNamed(collection);
  });

  test('a cut-out, a crop and a turn store one new photo, still see-through, with one upload', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const { viewer } = app;
    await page.context().route(MODEL, (route) =>
      route.fulfill({
        body: RED_CHANNEL_MODEL,
        contentType: 'application/octet-stream',
      }),
    );
    const title = uniqueName('Kette');
    await app.catalogue.do.addEntry(title);
    const card = app.catalogue.card(title);
    await card.do.uploadPhoto(
      await itemPhoto(page, testInfo.outputPath('chain.png')),
    );
    await expect(card.locators.images).toHaveCount(1, {
      timeout: PHOTO_ARRIVES,
    });
    // Only once it is stored: switched on first, the upload would open its review instead.
    await app.account.do.open();
    await app.account.do.toggleBackgroundRemoval();
    await expect(app.account.locators.backgroundRemoval.toggle).toBeChecked();
    await page.keyboard.press('Escape');
    await card.do.openImage();
    const before = await objectsOf(title);
    const uploads = countUploads(page);

    await viewer.do.removeBackground();
    await expect(viewer.locators.edit.apply).toBeEnabled({ timeout: 45_000 });
    await viewer.do.applyEdit();
    await viewer.do.cropByHand();
    await viewer.do.applyCropByHand();
    await viewer.do.rotate();
    await viewer.do.rotateRight();
    await viewer.do.applyRotation();
    // Three edits, shown from memory, and nothing sent yet.
    await expect(viewer.locators.photo).toHaveAttribute('src', /^blob:/);
    const edited = await shapeOf(viewer.locators.photo);
    expect(edited.height).toBeGreaterThan(edited.width);
    expect(uploads.count()).toBe(0);

    await viewer.do.saveSession();

    // One full size and one thumbnail, in the original's place.
    expect(uploads.count()).toBe(2);
    const replaced = await objectsOf(title);
    expect(replaced).toHaveLength(2);
    expect(replaced.filter((name) => before.includes(name))).toEqual([]);
    const stored = await shapeOf(viewer.locators.photo);
    expect(stored.height).toBeGreaterThan(stored.width);
    expect(stored.corner).toBe(0);
  });

  test('Undo steps back one edit at a time', async ({ on, page }, testInfo) => {
    const app = on(page);
    const { viewer } = app;
    await openedPhoto(app, {
      title: uniqueName('Zurück'),
      photo: await itemPhoto(page, testInfo.outputPath('undo.png')),
    });
    const original = await viewer.locators.photo.getAttribute('src');

    await viewer.do.rotate();
    await viewer.do.rotateRight();
    await viewer.do.applyRotation();
    await viewer.do.adjust();
    await viewer.do.setAdjustment('saturation', 0);
    await viewer.do.applyAdjustment();
    const adjusted = await viewer.locators.photo.getAttribute('src');

    await viewer.do.undoEdit();
    await expect(viewer.locators.photo).not.toHaveAttribute('src', adjusted!);
    expect((await shapeOf(viewer.locators.photo)).height).toBe(640);
    await viewer.do.undoEdit();

    await expect(viewer.locators.photo).toHaveAttribute('src', original!);
    await expect(viewer.locators.session.undo).toBeDisabled();
    await expect(viewer.locators.session.save).toBeDisabled();
  });

  test('Cancel, Escape and Close ask before discarding edits, and store nothing', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const { viewer, confirm } = app;
    const title = uniqueName('Verworfen');
    await openedPhoto(app, {
      title,
      photo: await itemPhoto(page, testInfo.outputPath('discard.png')),
    });
    const before = await objectsOf(title);
    const uploads = countUploads(page);

    // No edit yet: leaving says nothing.
    await viewer.do.toggleEdits();
    await expect(viewer.locators.session.controls).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(viewer.locators.session.controls).toHaveCount(0);
    await expect(confirm()).toHaveCount(0);

    await viewer.do.rotate();
    await viewer.do.rotateLeft();
    await viewer.do.applyRotation();
    await viewer.do.cancelSession();
    await expect(confirm()).toBeVisible();
    await confirm.do.cancel();
    await expect(viewer.locators.session.controls).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(confirm()).toBeVisible();
    await confirm.do.cancel();
    await viewer.do.close();
    await expect(confirm()).toBeVisible();
    await confirm.do.accept();

    await expect(viewer()).toHaveCount(0);
    expect(uploads.count()).toBe(0);
    expect(await objectsOf(title)).toEqual(before);
  });
});
