import { expect, test } from './test';

import type { PageTree } from '../pages';
// map.spec.ts counts pins; this is what happens when one is pressed, and with a location to give.
test.use({ locale: 'en-GB' });

async function openMap(app: PageTree) {
  await app.categories.do.open('Münzen');
  await app.map.do.open();
}

test.describe('the map, up close', () => {
  // The popup is built as DOM, not markup, so a collector's own text is never parsed as HTML.
  test('names the place and its entries when a pin is pressed', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await openMap(app);
    await expect(app.map.locators.pins).toHaveCount(2);
    await app.map.do.openPin();

    await expect(app.map.locators.popup).toBeVisible();
    await expect(app.map.locators.popup).toContainText(/Rome|Florence/);
    await expect(app.map.locators.popup).toContainText(
      /Silberdenar|Goldgulden/,
    );
  });

  // A row of buttons all called "Marker" tells a screen reader nothing apart.
  test('names each pin after its place', async ({ on, page }) => {
    const app = on(page);
    await openMap(app);
    await expect(app.map.locators.pins).toHaveCount(2);

    const names = await app.map.locators.pins.evaluateAll((pins) =>
      pins.map((pin) => pin.getAttribute('alt')).sort(),
    );
    expect(names).toEqual(['Florence', 'Rome']);
  });

  test('Escape closes the open popup first, then the map', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await openMap(app);
    await expect(app.map.locators.pins).toHaveCount(2);
    await app.map.locators.pins.first().focus();
    await page.keyboard.press('Enter');
    await expect(app.map.locators.popup).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(app.map.locators.popup).toHaveCount(0);
    await expect(app.map()).toBeVisible();
    await expect(app.map.locators.pins.first()).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(app.map()).toBeHidden();
  });

  test('Show in list narrows the catalogue to the pin’s entries, with a chip, until × or another collection', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await openMap(app);
    await expect(app.map.locators.pins).toHaveCount(2);
    await app.map.do.openPin();
    const place = (await app.map.locators.popup
      .locator('p')
      .first()
      .textContent())!;
    const there = await app.map.locators.popupTitles.allTextContents();
    const everywhere = await app.catalogue.locators.cardTitles.count();

    await app.map.do.showInList();

    await expect(app.catalogue.locators.placeFilter.name).toHaveText(place);
    await expect(app.catalogue.locators.cardTitles).toHaveText(there);
    expect(there.length).toBeLessThan(everywhere);

    // Search and place narrow together: a term matching nothing there empties the list.
    await app.catalogue.do.search('zzzznothing');
    await expect(app.catalogue.locators.texts.emptyTitle).toBeVisible();
    await app.catalogue.do.clearSearch();
    await expect(app.catalogue.locators.cardTitles).toHaveText(there);

    await app.catalogue.do.clearPlaceFilter();
    await expect(app.catalogue.locators.cardTitles).toHaveCount(everywhere);

    await app.map.do.open();
    await app.map.do.openPin();
    await app.map.do.showInList();
    await app.categories.do.open('Briefmarken');
    await expect(app.catalogue.locators.placeFilter.chip).toHaveCount(0);
  });

  // Leaflet's own zoom, not "zoom to me": that one awaits a position fix, which this would race.
  test('frames every pin again after zooming away from them', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await openMap(app);
    await expect(app.map.locators.pins).toHaveCount(2);
    await expect(app.map.locators.pins.first()).toBeInViewport();

    // More than one step, as the frame leaves room around the pins; Leaflet ignores a press while it still zooms.
    await expect(async () => {
      await app.map.do.zoomIn();
      await expect(app.map.locators.pins.first()).not.toBeInViewport({
        timeout: 1000,
      });
    }).toPass();

    await app.map.do.frameAllPins();

    // What framing promises: the pins are back on screen, not merely in the document.
    await expect(app.map.locators.pins).toHaveCount(2);
    await expect(app.map.locators.pins.first()).toBeInViewport();
  });
});

test.describe('the map, in German', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('lang', 'de'));
  });

  // Leaflet builds both itself, and left alone it labels them in English whatever the app's language.
  test('labels its zoom control, popup and attribution in the app language', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await openMap(app);

    await expect(app.map.locators.buttons.zoomIn).toHaveAccessibleName(
      'Vergrößern',
    );
    await expect(app.map.locators.buttons.zoomOut).toHaveAccessibleName(
      'Verkleinern',
    );
    await expect(app.map()).toContainText('OpenStreetMap-Mitwirkende');

    await expect(app.map.locators.pins).toHaveCount(2);
    await app.map.do.openPin();
    await expect(app.map.locators.buttons.closePopup).toHaveAccessibleName(
      'Schließen',
    );
  });
});

test.describe('the map, with a location to show', () => {
  test.use({
    geolocation: { latitude: 52.52, longitude: 13.405 },
    permissions: ['geolocation'],
  });

  // Permission already granted, so the marker arrives with the map rather than after a prompt.
  test('puts the collector on the map beside the collection', async ({
    on,
    page,
  }) => {
    const app = on(page);
    await openMap(app);
    await expect(app.map.locators.pins).toHaveCount(3);

    await expect(app.map.locators.pins.last()).toHaveAccessibleName(
      'You are here',
    );
    await app.map.locators.pins.last().click();
    await expect(app.map.locators.popup).toContainText('You are here');
  });

  // The position fix may land after the second tap; MapModal.test.tsx forces that order, geolocation cannot.
  test('keeps the later of two quick framing taps', async ({ on, page }) => {
    const app = on(page);
    await openMap(app);
    await expect(app.map.locators.pins).toHaveCount(3);

    await app.map.do.zoomToLocation();
    await app.map.do.frameAllPins();
    await expect(app.map.locators.buttons.zoomToLocation).toBeEnabled();

    await expect(app.map.locators.pins.first()).toBeInViewport();
  });
});
