import { type Locator } from '@playwright/test';

import { expect, test } from './test';

import { removeEntriesTitled } from './cleanup';
import { SEED } from './fixtures';
import { OTHER_PHOTO, PHOTO, PHOTO_ARRIVES, uniqueName } from './helpers';
import { apiAs, context, seededEntryId } from './rls/helpers';
// photos.spec.ts proves a photograph is stored; this opens it full size and walks the carousel.
test.use({ locale: 'en-GB' });

// Two real uploads before the first assertion, same as photos.spec.ts.
test.describe.configure({ timeout: 120_000 });

async function photoCount(token: string, itemId: string) {
  const { count, error } = await apiAs(token)
    .from('images')
    .select('id', { count: 'exact', head: true })
    .eq('item_id', itemId);
  if (error) throw error;
  return count ?? 0;
}

/** A stored photo's name from its signed URL: the uuid both its sizes share. */
async function storedName(photo: Locator) {
  const { pathname } = new URL((await photo.getAttribute('src'))!);
  return pathname.split('/').pop()!.split('.')[0];
}

test.describe('looking at a photograph full size', () => {
  test('opens, walks both ways between two, and closes on Escape', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.categories.do.open(SEED.viewerCategory);

    const title = uniqueName('Angeschaut');
    try {
      await app.catalogue.do.addEntry(title);
      const card = app.catalogue.card(title);

      await card.do.uploadPhoto(PHOTO);
      await expect(card.locators.images).toHaveCount(1, {
        timeout: PHOTO_ARRIVES,
      });
      await card.do.uploadPhoto(PHOTO);
      await expect(card.locators.images).toHaveCount(2, {
        timeout: PHOTO_ARRIVES,
      });

      // Drawn inside the photo, since the card clips an outline around it.
      const openImage = card.locators.buttons.openImage.first();
      await page.keyboard.press('Tab');
      await openImage.focus();
      await expect
        .poll(() =>
          openImage.evaluate(
            (button) => getComputedStyle(button, '::after').borderTopWidth,
          ),
        )
        .toBe('2px');

      // The card's pair shows thumbnails, so only the viewer asks for the next photo's full size.
      const nextName = await storedName(card.locators.images.nth(1));
      const nextFetched = page.waitForRequest((request) => {
        const file = new URL(request.url()).pathname.split('/').pop()!;
        return file.startsWith(`${nextName}.`) && !file.includes('.thumb.');
      });
      await card.do.openImage();
      await expect(app.viewer()).toBeVisible();
      await expect(app.viewer.locators.position).toHaveText('1 / 2');
      await nextFetched;

      // Arrow keys and the buttons drive the same carousel.
      await page.keyboard.press('ArrowRight');
      await expect(app.viewer.locators.position).toHaveText('2 / 2');
      await app.viewer.do.previous();
      await expect(app.viewer.locators.position).toHaveText('1 / 2');

      await page.keyboard.press('Escape');
      await expect(app.viewer()).toHaveCount(0);
    } finally {
      await removeEntriesTitled(title);
    }
  });

  // #785: the keyboard belonged to every open dialog, so Escape on the confirm closed the viewer too.
  test('a confirmation raised from it takes Escape and the arrows, and it stays open', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.categories.do.open(SEED.viewerCategory);

    const title = uniqueName('Gestapelt');
    try {
      await app.catalogue.do.addEntry(title);
      const card = app.catalogue.card(title);
      await card.do.uploadPhoto(PHOTO);
      await expect(card.locators.images).toHaveCount(1, {
        timeout: PHOTO_ARRIVES,
      });
      await card.do.uploadPhoto(PHOTO);
      await expect(card.locators.images).toHaveCount(2, {
        timeout: PHOTO_ARRIVES,
      });

      await card.do.openImage();
      await app.viewer.do.deleteImage();
      await expect(app.confirm()).toBeVisible();

      // The photograph behind the question must stay the one it asks about.
      await page.keyboard.press('ArrowRight');
      await expect(app.viewer.locators.position).toHaveText('1 / 2');

      await page.keyboard.press('Escape');
      await expect(app.confirm()).toHaveCount(0);
      await expect(app.viewer()).toBeVisible();
      await expect(app.viewer.locators.position).toHaveText('1 / 2');

      await page.keyboard.press('Escape');
      await expect(app.viewer()).toHaveCount(0);
      await expect(card.locators.images).toHaveCount(2);
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('makes a later photo the cover, which stays first after a reload and falls back to the oldest once deleted', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.categories.do.open(SEED.viewerCategory);
    const nameOf = (index: number) =>
      storedName(card.locators.images.nth(index));

    const title = uniqueName('Titelbild');
    const card = app.catalogue.card(title);
    try {
      await app.catalogue.do.addEntry(title);
      await card.do.uploadPhoto(PHOTO);
      await expect(card.locators.images).toHaveCount(1, {
        timeout: PHOTO_ARRIVES,
      });
      await card.do.uploadPhoto(OTHER_PHOTO);
      await expect(card.locators.images).toHaveCount(2, {
        timeout: PHOTO_ARRIVES,
      });
      const [oldest, later] = [await nameOf(0), await nameOf(1)];

      await card.do.openImage();
      // The cover itself is not offered.
      await expect(app.viewer.locators.buttons.makeCover).toHaveCount(0);
      await app.viewer.do.next();
      await app.viewer.do.makeCover();
      await expect(app.viewer.locators.position).toHaveText('1 / 2');
      await expect(app.viewer.locators.buttons.makeCover).toHaveCount(0);
      await app.viewer.do.close();
      await expect.poll(() => nameOf(0)).toBe(later);

      await page.reload({ waitUntil: 'networkidle' });
      await expect(card.locators.images).toHaveCount(2, {
        timeout: PHOTO_ARRIVES,
      });
      expect(await nameOf(0)).toBe(later);

      await card.do.openImage();
      await app.viewer.do.deleteImage();
      await app.confirm.do.accept();
      await app.toast.do.commitDeletion('images');
      await page.reload({ waitUntil: 'networkidle' });
      await expect(card.locators.images).toHaveCount(1, {
        timeout: PHOTO_ARRIVES,
      });
      expect(await nameOf(0)).toBe(oldest);
    } finally {
      await removeEntriesTitled(title);
    }
  });

  // #785: hidden with its last photograph, the viewer used to pop back open once Undo brought it back.
  test('closes for good once its only photograph is deleted, Undo included', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.categories.do.open(SEED.viewerCategory);

    const title = uniqueName('Einzelstück');
    try {
      await app.catalogue.do.addEntry(title);
      const card = app.catalogue.card(title);
      await card.do.uploadPhoto(PHOTO);
      await expect(card.locators.images).toHaveCount(1, {
        timeout: PHOTO_ARRIVES,
      });

      await card.do.openImage();
      await app.viewer.do.deleteImage();
      await app.confirm.do.accept();
      await expect(app.viewer()).toHaveCount(0);
      await expect(card.locators.images).toHaveCount(0);

      await app.toast.do.undo();
      await expect(card.locators.images).toHaveCount(1);
      await expect(app.viewer()).toHaveCount(0);
    } finally {
      await removeEntriesTitled(title);
    }
  });

  // A card signs only the five photographs it shows; the rest are signed once the carousel opens.
  test('shows a photograph past the card once the carousel reaches it', async ({
    on,
    page,
  }) => {
    test.setTimeout(240_000);
    const app = on(page);
    const { token, userId } = context();
    await app.categories.do.open(SEED.viewerCategory);

    const title = uniqueName('Sechsfach');
    try {
      await app.catalogue.do.addEntry(title);
      // Past five the card shows no more plates, so each upload is awaited by its photograph row instead.
      const itemId = await seededEntryId({ token, ownerId: userId, title });
      for (let upload = 1; upload <= 6; upload++) {
        // The control stays disabled until the card has shown the last one.
        await expect(
          app.catalogue.card(title).locators.uploadInput,
        ).toBeEnabled({ timeout: PHOTO_ARRIVES });
        await app.catalogue.card(title).do.uploadPhoto(PHOTO);
        await expect
          .poll(() => photoCount(token, itemId), { timeout: PHOTO_ARRIVES })
          .toBe(upload);
      }

      // A fresh page read, so nothing past the card is signed yet.
      await app.categories.do.open(SEED.viewerCategory);
      const card = app.catalogue.card(title);
      await expect(card.locators.images).toHaveCount(5, {
        timeout: PHOTO_ARRIVES,
      });

      await card.do.openImage();
      for (let step = 0; step < 5; step++)
        await page.keyboard.press('ArrowRight');
      await expect(app.viewer.locators.position).toHaveText('6 / 6');
      await expect(app.viewer.locators.photo).toHaveAttribute(
        'src',
        /\/object\/sign\//,
      );
    } finally {
      await removeEntriesTitled(title);
    }
  });
});
