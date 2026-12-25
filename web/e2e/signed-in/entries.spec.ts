import { expect, test } from './test';

import { removeEntriesTitled } from './cleanup';
import { SEED } from './fixtures';
import { expectTitles, uniqueName, visibleTitles } from './helpers';

// Writes are where RLS has to permit as well as forbid; an insert policy gone too strict fails here.
test.use({ locale: 'en-GB' });

test.describe('adding and removing entries', () => {
  // Its own collection: specs run in parallel, and writing into one another file counts fails both.
  test.beforeEach(async ({ on, page }) => {
    await on(page).categories.do.open(SEED.scratchCategory);
  });

  test('adds an entry and puts it at the front', async ({ on, page }) => {
    const title = uniqueName('Taler');
    try {
      await on(page).catalogue.do.addEntry(title);

      const titles = await visibleTitles(page);
      expect(titles[0]).toBe(title);
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('keeps what was typed into it', async ({ on, page }) => {
    const title = uniqueName('Dukat');
    try {
      await on(page).catalogue.do.addEntry(title, 'Geprägt in Venedig.');

      await expect(
        on(page).catalogue.card(title).locators.description,
      ).toHaveText('Geprägt in Venedig.');
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('keeps the line breaks in a description', async ({ on, page }) => {
    const title = uniqueName('Heller');
    const secondLine = uniqueName('Condition: VF');
    const description = `Bought: flea market 2019\n${secondLine}`;
    try {
      await on(page).catalogue.do.addEntry(title, description);
      await page.reload();

      const card = on(page).catalogue.card(title);
      // innerText is the rendered text, so it keeps the break only if the card shows one.
      await expect(card.locators.description).toHaveJSProperty(
        'innerText',
        description,
      );

      await card.do.edit();
      await expect(on(page).form.locators.inputs.description).toHaveValue(
        description,
      );
      await on(page).form.do.cancel();

      await on(page).catalogue.do.search(secondLine);
      await expectTitles(page, [title]);
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('shows the whole of a long description on request', async ({
    on,
    page,
  }) => {
    const title = uniqueName('Gedenktaler');
    const lines = Array.from({ length: 6 }, (_, line) => `Line ${line + 1}`);
    try {
      await on(page).catalogue.do.addEntry(title, lines.join('\n'));
      const { description, descriptionToggle } =
        on(page).catalogue.card(title).locators;
      const cut = (await description.boundingBox())!.height;

      await descriptionToggle.click();
      await expect
        .poll(async () => (await description.boundingBox())!.height)
        .toBeCloseTo(cut * 3, -1);

      await descriptionToggle.click();
      await expect
        .poll(async () => (await description.boundingBox())!.height)
        .toBe(cut);
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('finds a new entry by searching for it', async ({ on, page }) => {
    const title = uniqueName('Dublone');
    try {
      await on(page).catalogue.do.addEntry(title);

      await on(page).catalogue.do.search(title);
      await expectTitles(page, [title]);

      await on(page).catalogue.do.search('');
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('leaves the entry alone when the deletion is cancelled', async ({
    on,
    page,
  }) => {
    const title = uniqueName('Sesterz');
    try {
      await on(page).catalogue.do.addEntry(title);

      await on(page).catalogue.card(title).do.delete();
      await on(page).confirm.do.cancel();
      await expect(on(page).catalogue.card(title)()).toBeVisible();
    } finally {
      await removeEntriesTitled(title);
    }
  });

  test('edits an entry in place', async ({ on, page }) => {
    const title = uniqueName('Groschen');
    const renamed = `${title} (renamed)`;
    try {
      await on(page).catalogue.do.addEntry(title);

      await on(page).catalogue.card(title).do.edit();
      await on(page).form.do.fill({ title: renamed });
      await on(page).form.do.submit();

      await expect(on(page).catalogue.card(renamed)()).toBeVisible();
    } finally {
      // Both, whether the rename ran or not.
      await removeEntriesTitled(title);
      await removeEntriesTitled(renamed);
    }
  });

  test('shows every tag on offer inside the window, and a click on Save beside them saves', async ({
    on,
    page,
  }) => {
    const { catalogue, form } = on(page);
    const title = uniqueName('Kreuzer');
    // As many as the empty form has room for; more of them scroll.
    const tags = Array.from({ length: 4 }, (_, n) => `Medaille ${n}`);
    await page.route('**/rest/v1/rpc/list_category_tags', (route) =>
      route.fulfill({
        json: tags.map((tag) => ({ tag, uses: 1 })),
        headers: { 'access-control-allow-origin': '*' },
      }),
    );
    try {
      await catalogue.do.openEntryForm();
      await form.do.fill({ title });

      await form.do.typeTag('med');

      await expect(form.locators.tagOptions).toHaveText(tags);
      for (const option of await form.locators.tagOptions.all()) {
        await expect(option).toBeInViewport({ ratio: 0.99 });
      }
      // Scrolled further down for the list's sake, the window would shift back under the press once the list closes.
      await form.locators.inputs.tags.hover();
      await page.mouse.wheel(0, 200);
      await form.do.submit();
      await expect(catalogue.card(title)()).toBeVisible();
    } finally {
      await removeEntriesTitled(title);
    }
  });

  // Only a real browser makes a scrolling list a tab stop, so no unit test can see this.
  test('goes from the tag field to the buttons on Tab, past a list of tags long enough to scroll', async ({
    on,
    page,
  }) => {
    const { catalogue, form } = on(page);
    const tags = Array.from({ length: 8 }, (_, n) => `Medaille ${n}`);
    await page.route('**/rest/v1/rpc/list_category_tags', (route) =>
      route.fulfill({
        json: tags.map((tag) => ({ tag, uses: 1 })),
        headers: { 'access-control-allow-origin': '*' },
      }),
    );
    await catalogue.do.openEntryForm();
    await form.do.fill({ title: uniqueName('Kreuzer') });
    await form.do.typeTag('med');
    await expect(form.locators.tagOptions).toHaveText(tags);

    await page.keyboard.press('Tab');

    await expect(form.locators.buttons.cancel).toBeFocused();
    await expect(form.locators.tagOptions).toHaveCount(0);
  });

  test('offers the tags the collection already has while typing one', async ({
    on,
    page,
  }) => {
    const first = uniqueName('Kreuzer');
    const second = uniqueName('Pfennig');
    const number = Date.now();
    const tag = `Silbermünze ${number}`;
    const typed = `MUNZE ${number}`;
    try {
      await on(page).catalogue.do.openEntryForm();
      await on(page).form.do.fill({ title: first });
      await on(page).form.do.addTag(tag);
      await on(page).form.do.submit();
      await expect(on(page).catalogue.card(first)()).toBeVisible();

      await on(page).catalogue.do.openEntryForm();
      await on(page).form.do.fill({ title: second });
      await on(page).form.do.typeTag(typed);
      await expect(on(page).form.locators.tagOptions).toHaveText([tag]);

      // The first Escape is the list's; the form, with what was typed, stays.
      await page.keyboard.press('Escape');
      await expect(on(page).form.locators.tagOptions).toHaveCount(0);
      await expect(on(page).form.locators.inputs.title).toHaveValue(second);

      await on(page).form.do.typeTag('');
      await on(page).form.do.typeTag(typed);
      await on(page).form.locators.tagOptions.click();
      await expect(on(page).form.locators.tags).toHaveText([tag]);
      await on(page).form.do.submit();
      await expect(on(page).catalogue.card(second).locators.tags).toHaveText([
        tag,
      ]);

      // Editing offers them too, here by keyboard.
      await on(page).catalogue.card(second).do.edit();
      await on(page).form.do.removeLastTag();
      await expect(on(page).form.locators.tags).toHaveCount(0);
      await on(page).form.do.typeTag(typed);
      await expect(on(page).form.locators.tagOptions).toHaveText([tag]);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(on(page).form.locators.tags).toHaveText([tag]);

      // Removed and typed again, a tag takes the case it is given.
      await on(page).form.do.removeLastTag();
      await on(page).form.do.addTag(tag.toUpperCase());
      await on(page).form.do.submit();
      await expect(on(page).catalogue.card(second).locators.tags).toHaveText([
        tag.toUpperCase(),
      ]);
    } finally {
      await removeEntriesTitled(first);
      await removeEntriesTitled(second);
    }
  });

  test('is written on the whole screen of a phone, also above its keyboard, and in a window on a laptop', async ({
    on,
    page,
  }) => {
    const title = uniqueName('Stüber');
    const { catalogue, form } = on(page);
    const { panel, buttons, inputs } = form.locators;
    try {
      await page.setViewportSize({ width: 360, height: 640 });
      await catalogue.do.openEntryForm();
      await expect(inputs.title).toBeVisible();
      expect(await panel.boundingBox()).toEqual({
        x: 0,
        y: 0,
        width: 360,
        height: 640,
      });
      await form.do.fill({ title });

      // What an open keyboard leaves, as layout.tsx has it take its room from the page.
      await page.setViewportSize({ width: 360, height: 320 });
      await form.do.scrollBy(1000);
      await expect(buttons.submit).toBeInViewport({ ratio: 1 });
      await expect(buttons.close).toBeInViewport({ ratio: 1 });
      await form.do.submit();
      await expect(catalogue.card(title)()).toBeVisible();

      await page.setViewportSize({ width: 1280, height: 720 });
      await catalogue.do.openEntryForm();
      await expect(inputs.title).toBeVisible();
      const box = (await panel.boundingBox())!;
      expect(box.width).toBeLessThan(700);
      expect(box.y).toBeGreaterThan(0);
      expect(box.y + box.height).toBeLessThan(720);
    } finally {
      await removeEntriesTitled(title);
    }
  });

  // The database trims whitespace on write, and the app shows the returned row rather than the typed one.
  test('stores a title as the database normalises it', async ({ on, page }) => {
    const title = uniqueName('Batzen');
    try {
      await on(page).catalogue.do.addEntry(`   ${title}   `);

      await expect(on(page).catalogue.card(title).locators.title).toHaveText(
        title,
      );
    } finally {
      await removeEntriesTitled(title);
    }
  });
});
