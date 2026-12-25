import { expect, test } from './test';

import { removeEntriesTitled } from './cleanup';
import { SEED } from './fixtures';
import { answerGeocoder, uniqueName } from './helpers';
// The geocoder is always faked; what is real is that its coordinates survive the round trip to Postgres.
test.use({ locale: 'en-GB' });

/** One hit, shaped the way Photon answers, with coordinates to keep. */
const BREMEN = {
  features: [
    {
      properties: {
        osm_id: 424432,
        city: 'Bremen',
        state: 'Bremen',
        country: 'Germany',
      },
      geometry: { type: 'Point', coordinates: [8.8017, 53.0793] },
    },
  ],
};

test.describe('an entry with a place and tags', () => {
  test.beforeEach(async ({ on, page }) => {
    await answerGeocoder(page, BREMEN.features);
    await on(page).categories.do.open(SEED.detailCategory);
  });

  test('is filled in through the form and keeps what was picked', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const title = uniqueName('Beschriftet');
    try {
      await app.catalogue.do.openEntryForm();
      await app.form.do.fill({ title });

      await app.form.do.pickPlace('Bremen');
      // The picked option's label, not the typed text, is what is stored.
      await expect(app.form.locators.inputs.place).toHaveValue(
        'Bremen, Germany',
      );

      await app.form.do.addTag('hansestadt');
      await app.form.do.addTag('weserstadt', ',');
      // The same tag twice is refused rather than duplicated.
      await app.form.do.addTag('hansestadt');
      await expect(app.form.tag('hansestadt')).toHaveCount(1);

      await app.form.do.removeTag('weserstadt');
      await expect(app.form.tag('weserstadt')).toHaveCount(0);

      // Typed and left there: saving takes it along like the text of any other field.
      await app.form.do.typeTag('roland');
      await app.form.do.submit();

      const card = app.catalogue.card(title);
      await expect(card.locators.place).toHaveText('Bremen, Germany');
      await expect(card.locators.tags).toHaveText(['hansestadt', 'roland']);

      // Only a real database can show the coordinates were stored, not just the name beside them.
      await app.map.do.open();
      await expect(app.map.locators.pins).toHaveCount(1);
    } finally {
      await page.keyboard.press('Escape');
      await removeEntriesTitled(title);
    }
  });

  // The suggestions lie over the tag field below, so a keyboard user has to be able to leave them.
  test('is left by keyboard without picking a place: Escape closes the suggestions, Tab goes on to the tags', async ({
    on,
    page,
  }) => {
    const { catalogue, form } = on(page);
    await catalogue.do.openEntryForm();

    await form.locators.inputs.place.fill('Brem');
    await expect(form.locators.placeOptions).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(form.locators.placeOptions).toHaveCount(0);
    await expect(form.locators.inputs.place).toBeFocused();

    await form.locators.inputs.place.fill('Bremen');
    await expect(form.locators.placeOptions).toHaveCount(1);
    await page.keyboard.press('Tab');
    await expect(form.locators.placeOptions).toHaveCount(0);
    await expect(form.locators.inputs.tags).toBeFocused();
  });

  test('drops a tag with Backspace when the field is empty', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const title = uniqueName('Rückwärts');
    try {
      await app.catalogue.do.openEntryForm();
      await app.form.do.fill({ title });

      await app.form.do.addTag('vorher');
      await expect(app.form.tag('vorher')).toHaveCount(1);

      await app.form.do.removeLastTag();
      await expect(app.form.tag('vorher')).toHaveCount(0);

      await app.form.do.submit();
      await expect(app.catalogue.card(title).locators.tags).toHaveCount(0);
    } finally {
      await removeEntriesTitled(title);
    }
  });

  // Every dismissal of the form routes through one guard, so a stray tap cannot lose an edit.
  test('asks before throwing away a half-written entry', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await app.catalogue.do.openEntryForm();
    await app.form.do.fill({ title: 'Halb getippt' });

    await page.keyboard.press('Escape');
    await expect(app.confirm.locators.message).toContainText(
      'Discard your changes?',
    );

    await app.confirm.do.cancel();
    await expect(app.form.locators.inputs.title).toHaveValue('Halb getippt');

    await app.form.do.cancel();
    await app.confirm.do.accept();
    await expect(app.form.locators.inputs.title).toHaveCount(0);
  });

  // On a slow device the guard learned of the typing a task late, so this closed the form unasked every time.
  test('asks even when Escape follows the typing at once, on a slow CPU', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await app.catalogue.do.openEntryForm();
    await app.form.do.fill({ title: 'Schnell verworfen' });

    await page.keyboard.press('Escape');

    await expect(app.confirm.locators.message).toContainText(
      'Discard your changes?',
      { timeout: 15_000 },
    );
    await app.confirm.do.cancel();
    await expect(app.form.locators.inputs.title).toHaveValue(
      'Schnell verworfen',
    );
  });

  // The edit modal is the one caller with a Cancel button, and it goes through the same guard.
  test('leaves an entry alone when an edit is cancelled', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const title = uniqueName('Unverändert');
    try {
      await app.catalogue.do.addEntry(title);

      await app.catalogue.card(title).do.edit();
      await app.form.do.pickPlace('Bremen');

      await app.form.do.cancel();
      await app.confirm.do.accept();

      await expect(app.form.locators.inputs.title).toHaveCount(0);
      await expect(app.catalogue.card(title).locators.place).toHaveCount(0);
    } finally {
      await removeEntriesTitled(title);
    }
  });
});
