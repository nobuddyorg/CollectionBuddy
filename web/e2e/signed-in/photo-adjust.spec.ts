import { type Locator } from '@playwright/test';

import { expect, test } from './test';

import { expectNoSeriousA11yViolations } from '../axe';
import { removeCategoryNamed } from './cleanup';
import {
  itemPhoto,
  PHOTO_ARRIVES,
  tiltedCardPhoto,
  uniqueName,
} from './helpers';
import { context, seededEntryId, storedObjects } from './rls/helpers';
import type { PageTree } from '../pages';

// An adjustment re-encodes and re-uploads for real, in the photo worker; no model is involved.
test.use({ locale: 'en-GB' });

test.describe.configure({ timeout: 120_000 });

/** The shown photo as stored: its top-left corner's RGBA. */
async function storedCorner(photo: Locator) {
  return photo.evaluate(async (element: HTMLImageElement) => {
    await element.decode();
    const canvas = document.createElement('canvas');
    canvas.width = element.naturalWidth;
    canvas.height = element.naturalHeight;
    const drawing = canvas.getContext('2d')!;
    drawing.drawImage(element, 0, 0);
    return Array.from(drawing.getImageData(4, 4, 1, 1).data);
  });
}

/** What the collector stored under one entry, both sizes of each photo. */
async function objectsOf(title: string) {
  const { token, userId } = context();
  const itemId = await seededEntryId({ token, ownerId: userId, title });
  const objects = await storedObjects(token, `${userId}/${itemId}`);
  return objects.map((object) => object.name);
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

test.describe('editing a stored photo', () => {
  // A collection of its own: a save replaces the photo's objects, which another spec's page on a shared one may still be signing.
  let collection = '';

  test.beforeEach(async ({ on, page }) => {
    collection = uniqueName('E2E Anpassen');
    await on(page).categories.do.load();
    await on(page).categories.do.create(collection);
  });

  test.afterEach(async () => {
    await removeCategoryNamed(collection);
  });

  test('Edit opens the edits beside Delete, and Escape leaves them before the viewer', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const { viewer } = app;
    await openedPhoto(app, {
      title: uniqueName('Werkzeuge'),
      photo: await itemPhoto(page, testInfo.outputPath('edits.png')),
    });
    await expect(viewer.locators.buttons.edit).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(viewer.locators.buttons.rotate).toHaveCount(0);
    await expect(viewer.locators.buttons.deleteImage).toBeVisible();

    await viewer.do.toggleEdits();
    await expect(viewer.locators.buttons.edit).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    for (const tool of [
      viewer.locators.buttons.cropByHand,
      viewer.locators.buttons.rotate,
      viewer.locators.buttons.adjust,
    ]) {
      await expect(tool).toBeVisible();
    }
    await expectNoSeriousA11yViolations(page, testInfo);

    await page.keyboard.press('Escape');
    await expect(viewer.locators.editTools).toHaveCount(0);
    await expect(viewer.locators.buttons.edit).toBeFocused();
    await expect(viewer()).toBeVisible();

    await page.keyboard.press('Enter');
    await expect(viewer.locators.editTools).toBeVisible();
    await viewer.do.rotate();
    await expect(viewer.locators.editTools).toHaveCount(0);
    // Its button is gone, so focus goes to the panel that took its place.
    await expect(viewer.locators.rotation.controls).toBeFocused();
    await viewer.do.cancelRotation();
    // Back to the session, its edits under Edit again.
    await expect(viewer.locators.editTools).toBeVisible();
    await expect(viewer.locators.buttons.edit).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(viewer.locators.editTools).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(viewer()).toHaveCount(0);
  });

  test('the edits fit a phone, clear of Close', async ({
    on,
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const app = on(page);
    await openedPhoto(app, {
      title: uniqueName('Telefon'),
      photo: await itemPhoto(page, testInfo.outputPath('phone.png')),
    });

    await app.viewer.do.openEdits();

    const tools = (await app.viewer.locators.editTools.boundingBox())!;
    const close = (await app.viewer.locators.buttons.close.boundingBox())!;
    expect(tools.x).toBeGreaterThanOrEqual(0);
    expect(tools.x + tools.width).toBeLessThanOrEqual(360);
    const overlaps =
      tools.x < close.x + close.width &&
      close.x < tools.x + tools.width &&
      tools.y < close.y + close.height &&
      close.y < tools.y + tools.height;
    expect(overlaps).toBe(false);
  });

  test('brightness previewed live is saved as one new photo in its place', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const title = uniqueName('Heller');
    await openedPhoto(app, {
      title,
      photo: await itemPhoto(page, testInfo.outputPath('brighter.png')),
    });
    const before = await objectsOf(title);
    const [red] = await storedCorner(app.viewer.locators.photo);

    await app.viewer.do.adjust();
    await expect(app.viewer.locators.adjust.apply).toBeDisabled();
    await app.viewer.do.setAdjustment('brightness', 150);
    await expect(app.viewer.locators.photo).toHaveCSS(
      'filter',
      'brightness(1.5) contrast(1) saturate(1)',
    );
    await expectNoSeriousA11yViolations(page, testInfo);
    await app.viewer.do.saveAdjustment();

    // The #202020 background, half as bright again; the stored WebP shifts it a little.
    const [brighter] = await storedCorner(app.viewer.locators.photo);
    expect(Math.abs(brighter - red * 1.5)).toBeLessThanOrEqual(3);
    // The original's two objects went; the adjustment's two came.
    const replaced = await objectsOf(title);
    expect(replaced).toHaveLength(2);
    expect(replaced.filter((name) => before.includes(name))).toEqual([]);
  });

  test('a cut-out stays see-through once adjusted', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    await openedPhoto(app, {
      title: uniqueName('Ausgeschnitten'),
      photo: await tiltedCardPhoto(page, {
        path: testInfo.outputPath('cut-out.png'),
        tilt: 0,
      }),
    });

    await app.viewer.do.adjust();
    await app.viewer.do.setAdjustment('saturation', 0);
    await app.viewer.do.setAdjustment('contrast', 120);
    await app.viewer.do.saveAdjustment();

    const [, , , alpha] = await storedCorner(app.viewer.locators.photo);
    expect(alpha).toBe(0);
  });

  test('Reset, Cancel and Escape store nothing', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const title = uniqueName('Unberührt');
    await openedPhoto(app, {
      title,
      photo: await itemPhoto(page, testInfo.outputPath('untouched.png')),
    });
    const before = await objectsOf(title);
    const shown = await app.viewer.locators.photo.getAttribute('src');

    await app.viewer.do.adjust();
    await app.viewer.do.setAdjustment('contrast', 60);
    await app.viewer.do.resetAdjustment();
    await expect(app.viewer.locators.adjust.apply).toBeDisabled();
    await app.viewer.do.setAdjustment('saturation', 180);
    await app.viewer.do.cancelAdjustment();
    await app.viewer.do.adjust();
    await app.viewer.do.setAdjustment('brightness', 70);
    await page.keyboard.press('Escape');

    await expect(app.viewer.locators.adjust.controls).toHaveCount(0);
    await expect(app.viewer()).toBeVisible();
    await expect(app.viewer.locators.photo).toHaveAttribute('src', shown!);
    expect(await objectsOf(title)).toEqual(before);
  });
});
