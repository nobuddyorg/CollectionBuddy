import { expect, test } from './test';

import { removeCategoryNamed } from './cleanup';
import {
  answerGeocoder,
  expectTitles,
  GEOCODER,
  photonFeature,
  uniqueName,
} from './helpers';

// Pin coordinates come from the seed data, so no run depends on a public geocoder being up.
test.use({ locale: 'en-GB' });

test.describe('the map', () => {
  test.beforeEach(async ({ on, page }) => {
    await on(page).categories.do.open('Münzen');
  });

  test('draws a pin for each entry that has a place', async ({ on, page }) => {
    await on(page).map.do.open();
    await expect(on(page).map.locators.pins).toHaveCount(2);
  });

  test('narrows with the search, as the grid does', async ({ on, page }) => {
    await on(page).catalogue.do.search('Silberdenar');
    await expectTitles(page, ['Silberdenar']);

    await on(page).map.do.open();
    await expect(on(page).map.locators.pins).toHaveCount(1);
    await expect(on(page).map.locators.texts.searchNote).toHaveText(
      'Pins for entries matching your search “Silberdenar”',
    );
  });

  test('ignores a search too short for the list to use', async ({
    on,
    page,
  }) => {
    await on(page).catalogue.do.search('si');
    await expect(on(page).catalogue.locators.cards).toHaveCount(3);

    await on(page).map.do.open();
    await expect(on(page).map.locators.pins).toHaveCount(2);
    await expect(on(page).map.locators.texts.searchNote).toBeHidden();
  });

  test('says there is nothing to show when the search matches no place', async ({
    on,
    page,
  }) => {
    await on(page).catalogue.do.search('zzzznothing');
    await expectTitles(page, []);

    await on(page).catalogue.do.openMap();
    await expect(on(page).map.locators.texts.empty).toContainText(
      'No locations match your search',
    );
  });

  test('shows only the other collection when that one is open', async ({
    on,
    page,
  }) => {
    await on(page).categories.do.open('Briefmarken');
    await on(page).map.do.open();
    await expect(on(page).map.locators.pins).toHaveCount(1);
  });
});

// Hand-typed places carry no coordinates, so the map looks each up and pins arrive one at a time.
const LOOKED_UP: Record<string, [number, number]> = {
  Aachen: [6.0839, 50.7753],
  Bonn: [7.0982, 50.7374],
  Dresden: [13.7373, 51.0504],
};

test.describe('a map whose places are still being looked up', () => {
  test('ends with exactly one pin per place as the lookups land', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const name = uniqueName('E2E Landkarte');
    // No suggestions while typing and none for the save's lookup, so each place is stored without coordinates.
    await answerGeocoder(page, []);

    await app.categories.do.load();
    await app.categories.do.create(name);
    try {
      for (const place of Object.keys(LOOKED_UP)) {
        const title = `Fund in ${place}`;
        await app.catalogue.do.openEntryForm();
        await app.form.do.fill({ title });
        await app.form.locators.inputs.place.fill(place);
        await app.form.do.submit();
        await expect(app.catalogue.card(title).locators.place).toHaveText(
          place,
        );
      }

      await page.unroute(GEOCODER);
      await page.route(GEOCODER, (route) => {
        const query =
          new URL(route.request().url()).searchParams.get('q') ?? '';
        const coordinates = LOOKED_UP[query];
        return route.fulfill({
          json: {
            features: coordinates ? [photonFeature(query, coordinates)] : [],
          },
        });
      });

      await app.map.do.open();
      await expect(app.map.locators.pins).toHaveCount(3);
    } finally {
      await removeCategoryNamed(name);
    }
  });
});

const TRIER: [number, number] = [6.6413, 49.7596];

test.describe('a place typed without picking a suggestion', () => {
  test('is located when the entry is saved, so the map asks Photon nothing', async ({
    on,
    page,
  }) => {
    const app = on(page);
    const name = uniqueName('E2E Ort beim Speichern');
    // Suggestions ask for five results, the save's lookup for one: only the save finds the place.
    await page.route(GEOCODER, (route) => {
      const limit = new URL(route.request().url()).searchParams.get('limit');
      return route.fulfill({
        json: {
          features: limit === '1' ? [photonFeature('Trier', TRIER)] : [],
        },
      });
    });

    await app.categories.do.load();
    await app.categories.do.create(name);
    try {
      const title = 'Fund in Trier';
      await app.catalogue.do.openEntryForm();
      await app.form.do.fill({ title });
      await app.form.locators.inputs.place.fill('Trier');
      await app.form.do.submit();
      await expect(app.catalogue.card(title).locators.place).toHaveText(
        'Trier',
      );

      await page.unroute(GEOCODER);
      const lookups: string[] = [];
      await page.route(GEOCODER, (route) => {
        lookups.push(route.request().url());
        return route.fulfill({ status: 503, body: '' });
      });

      await app.map.do.open();
      await expect(app.map.locators.pins).toHaveCount(1);
      await expect(app.map.locators.texts.unplaced).toBeHidden();
      expect(lookups).toEqual([]);
    } finally {
      await removeCategoryNamed(name);
    }
  });
});
