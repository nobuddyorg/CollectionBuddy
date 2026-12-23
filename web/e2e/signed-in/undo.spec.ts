import { expect, test } from './test';

import { expectNoSeriousA11yViolations } from '../axe';
import { removeEntriesTitled } from './cleanup';
import { SEED, titlesIn } from './fixtures';
import { expectTitles, uniqueName } from './helpers';

// The undo window is the one place the interface and the database deliberately disagree for a while.
test.use({ locale: 'en-GB' });

test.describe('taking a deletion back', () => {
  test.beforeEach(async ({ on, page }) => {
    await on(page).categories.do.open(SEED.undoCategory);
  });

  test('puts the entry back, and it is still there after a reload', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const title = uniqueName('Doch nicht');
    try {
      await app.catalogue.do.addEntry(title);
      await app.catalogue.do.removeEntry(title);

      await app.toast.do.undo();
      await expect(app.catalogue.card(title)()).toBeVisible();

      // The row was never deleted, so it survives a trip to the database.
      await app.categories.do.open(SEED.undoCategory);
      await expect(app.catalogue.card(title)()).toBeVisible();
    } finally {
      await removeEntriesTitled(title);
    }
  });

  // The row exists until the toast closes, so a list opened meanwhile reads it back.
  test('the entry stays gone in the collection left and opened again, until Undo', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const title = uniqueName('Kurz weg');
    const kept = uniqueName('Bleibt da');
    const openByTab = async (name: string) => {
      await app.categories.do.openPanel();
      await app.categories.tab(name).click();
      await expect(app.categories.locators.selected).toHaveText(name);
    };
    try {
      await app.catalogue.do.addEntry(kept);
      await app.catalogue.do.addEntry(title);
      await app.catalogue.do.removeEntry(title);

      await openByTab('Münzen');
      await expectTitles(page, titlesIn('Münzen'));
      await openByTab(SEED.undoCategory);
      await expect(app.catalogue.card(kept)()).toBeVisible();
      await expect(app.catalogue.card(title)()).toHaveCount(0);

      await app.toast.do.undo();
      await expect(app.catalogue.card(title)()).toBeVisible();
    } finally {
      await removeEntriesTitled(title);
      await removeEntriesTitled(kept);
    }
  });

  // WCAG 2.2.1: Undo sits last in the tab order, so the shortcut is how the keyboard reaches it in time.
  test('a keyboard user takes it back with the shortcut, from wherever focus landed', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const title = uniqueName('Per Tastatur');
    try {
      await app.catalogue.do.addEntry(title);
      await app.catalogue.do.removeEntryByKeyboard(title);
      await expect(app.toast.locators.buttons.action).toBeVisible();

      await app.toast.do.undoByKeyboard();
      await expect(app.catalogue.card(title)()).toBeVisible();
      await expect(app.toast.locators.buttons.action).toHaveCount(0);

      await app.categories.do.open(SEED.undoCategory);
      await expect(app.catalogue.card(title)()).toBeVisible();
    } finally {
      await removeEntriesTitled(title);
    }
  });

  // The page's own ring colour is the toast's background, so there the ring takes the text colour.
  test('a keyboard user sees which toast button has focus', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const title = uniqueName('Sichtbarer Fokus');
    try {
      await app.catalogue.do.addEntry(title);
      await app.catalogue.do.removeEntryByKeyboard(title);

      const { action, close } = app.toast.locators.buttons;
      const textColour = await action.evaluate(
        (button) => getComputedStyle(button).color,
      );
      await action.focus();
      await expect(action).toHaveCSS('outline-style', 'solid');
      await expect(action).toHaveCSS('outline-color', textColour);

      await page.keyboard.press('Tab');
      await expect(close).toBeFocused();
      await expect(close).toHaveCSS('outline-style', 'solid');
      await expect(close).toHaveCSS('outline-color', textColour);
      await app.toast.do.undoByKeyboard();
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('the undo toast has no serious or critical violations', async ({
    on,
    page,
  }, testInfo) => {
    const app = on(page);
    const title = uniqueName('Barrierefrei');
    try {
      await app.catalogue.do.addEntry(title);
      await app.catalogue.do.removeEntry(title);
      // Held, so the delete cannot go out while axe runs.
      await app.toast.do.hold();
      await app.catalogue.do.waitForCardsSettled();
      await expectNoSeriousA11yViolations(page, testInfo);
      await app.toast.do.undo();
    } finally {
      await removeEntriesTitled(title);
    }
  });

  // A refetch inside the undo window finds the row still there and must not put the card back.
  test('stays gone when the catalogue reloads inside the undo window', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const title = uniqueName('Bleibt weg');
    try {
      await app.catalogue.do.addEntry(title);
      await app.catalogue.do.removeEntry(title);

      // Clearing the search box refetches the collection while the delete is still pending.
      await app.catalogue.do.search(title);
      await app.catalogue.do.search('');
      // Waits for that refetch to land, or the absence below predates the request.
      await expect(app.catalogue.card('Rückgängigstück')()).toBeVisible();
      await expect(app.catalogue.card(title)()).toHaveCount(0);
    } finally {
      await removeEntriesTitled(title);
    }
  });
});
