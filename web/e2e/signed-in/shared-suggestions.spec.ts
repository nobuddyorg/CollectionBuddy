import { randomUUID } from 'node:crypto';

import { type Browser } from '@playwright/test';

import { expect, test } from './test';

import { expectNoSeriousA11yViolations } from '../axe';
import {
  adminApi,
  browserState,
  fileEntry,
  freshCollector,
} from './collectors';
import { SEED } from './fixtures';
import { itemPhoto, PHOTO_ARRIVES, uniqueName } from './helpers';
import { share, unshare } from './rls/helpers';
import { answerSuggest, turnOnSuggestions } from './suggestionStubs';

test.use({ locale: 'en-GB' });

// Two browsers and real accounts do not reliably fit the default 30s under parallel load.
test.describe.configure({ timeout: 120_000 });

type Collector = Awaited<ReturnType<typeof freshCollector>>;

// New accounts, whose switches are really saved; no other spec shares them.
const newCollector = (role: string) =>
  freshCollector(
    `e2e-both-on-${role}-${randomUUID()}@collectionbuddy.test`,
    SEED.accountDeletion.password,
  );

async function removeAccounts(accounts: { userId: string }[]) {
  for (const { userId } of accounts) {
    const { error } = await adminApi().auth.admin.deleteUser(userId);
    if (error) throw error;
  }
}

/** A browser of its own, signed in as `collector`. */
const deviceOf = (browser: Browser, origin: string, collector: Collector) =>
  browser.newContext({
    storageState: browserState(origin, collector),
    locale: 'en-GB',
  });

/** One entry in it, as opening a collection waits for a card. */
async function newCollection(owner: Collector, name: string): Promise<string> {
  const { data, error } = await owner.client
    .from('categories')
    .insert({ name })
    .select('id')
    .single<{ id: string }>();
  if (error) throw error;
  await fileEntry(owner.client, {
    categoryId: data.id,
    fields: { title: 'Wappen' },
  });
  return data.id;
}

test.describe('the switch for suggestions', () => {
  test('is the account’s: turned on on one device, it is on on the next', async ({
    on,
    browser,
    baseURL,
  }) => {
    const { origin } = new URL(baseURL!);
    const owner = await newCollector('devices');
    const [first, second] = [
      await deviceOf(browser, origin, owner),
      await deviceOf(browser, origin, owner),
    ];

    try {
      const page = await first.newPage();
      const app = on(page);
      await app.categories.do.load();
      const saved = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().includes('/rest/v1/suggestion_opt_ins'),
      );
      await turnOnSuggestions(app, page);
      expect((await saved).ok()).toBe(true);

      const other = on(await second.newPage());
      await other.categories.do.load();
      await other.account.do.open();

      await expect(other.account.locators.suggestions.toggle).toBeChecked();
    } finally {
      await first.close();
      await second.close();
      await removeAccounts([owner]);
    }
  });
});

test.describe('suggestions in a collection shared to edit', () => {
  test('send no photo until its owner has them on too, say why, and stop once the owner turns them off', async ({
    on,
    browser,
    baseURL,
  }, testInfo) => {
    const { origin } = new URL(baseURL!);
    const owner = await newCollector('owner');
    const editor = await newCollector('editor');
    const collection = uniqueName('Gemeinschaft');
    const categoryId = await newCollection(owner, collection);
    await share({
      token: owner.token,
      categoryId,
      invitedEmail: editor.email,
      role: 'editor',
    });
    const { error } = await editor.client
      .from('suggestion_opt_ins')
      .insert({ user_id: editor.userId });
    expect(error).toBeNull();
    const [ownerDevice, editorDevice] = [
      await deviceOf(browser, origin, owner),
      await deviceOf(browser, origin, editor),
    ];

    try {
      const page = await editorDevice.newPage();
      const app = on(page);
      const { suggestions } = app;
      const asked = await answerSuggest(page, {
        json: {
          title: 'Reichsadler',
          other_titles: [],
          place: '',
          tags: [],
          text: '',
        },
      });
      const photo = await itemPhoto(page, testInfo.outputPath('coin.png'));
      await app.categories.do.open(collection);
      await app.catalogue.do.openEntryForm();

      await expect(suggestions.locators.blocked).toContainText(
        "The collection's owner has not turned on",
      );
      await suggestions.do.choosePhoto(photo);
      await expect(app.form.locators.attachedPhoto).toBeVisible();
      const { suggest } = suggestions.locators.buttons;
      await expect(suggest).toHaveAttribute('aria-disabled', 'true');
      await expect(suggest).toHaveAccessibleDescription(/no photo is sent/);
      await expectNoSeriousA11yViolations(page, testInfo);
      // Forced, as Playwright waits for a button that says it is disabled.
      await suggest.click({ force: true });
      await expect(suggestions.locators.status).toBeEmpty();
      expect(asked).toEqual([]);
      await app.form.do.close();
      await app.confirm.do.accept();

      const ownerPage = await ownerDevice.newPage();
      const ownerApp = on(ownerPage);
      await ownerApp.categories.do.load();
      const saved = ownerPage.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().includes('/rest/v1/suggestion_opt_ins'),
      );
      await turnOnSuggestions(ownerApp, ownerPage);
      expect((await saved).ok()).toBe(true);

      await app.catalogue.do.openEntryForm();
      await suggestions.do.choosePhoto(photo);
      await expect(suggestions()).toContainText('to Cloudflare');
      await expect(suggestions.locators.blocked).toHaveCount(0);
      await suggestions.do.suggest();
      await expect(suggestions.locators.chips.titles).toContainText([
        'Reichsadler',
      ]);
      expect(asked).toEqual(['POST']);

      await app.form.do.close();
      await app.confirm.do.accept();

      // An entry the owner made, with the photo the owner stored in it.
      await ownerApp.categories.do.open(collection);
      const owned = ownerApp.catalogue.card('Wappen');
      await owned.do.uploadPhoto(photo);
      await expect(owned.locators.images).toBeVisible({
        timeout: PHOTO_ARRIVES,
      });
      await app.categories.do.open(collection);
      await expect(app.catalogue.card('Wappen').locators.images).toBeVisible();
      await app.catalogue.card('Wappen').do.edit();
      await suggestions.do.suggest();
      await expect(suggestions.locators.chips.titles).toContainText([
        'Reichsadler',
      ]);
      expect(asked).toEqual(['POST', 'POST']);

      // Off again behind the open form: asked afresh before the next photo leaves.
      const { error: offError } = await owner.client
        .from('suggestion_opt_ins')
        .delete()
        .eq('user_id', owner.userId);
      expect(offError).toBeNull();
      await suggestions.do.suggest();

      await expect(suggestions.locators.blocked).toBeVisible();
      expect(asked).toEqual(['POST', 'POST']);
    } finally {
      await ownerDevice.close();
      await editorDevice.close();
      await removeAccounts([owner, editor]);
    }
  });

  test('say that access ended while the form was open, not that the photo is gone', async ({
    on,
    browser,
    baseURL,
  }, testInfo) => {
    const owner = await newCollector('revoking-owner');
    const editor = await newCollector('former-editor');
    const collection = uniqueName('Leihgabe');
    const categoryId = await newCollection(owner, collection);
    const shareId = await share({
      token: owner.token,
      categoryId,
      invitedEmail: editor.email,
      role: 'editor',
    });
    for (const { client, userId } of [owner, editor]) {
      const { error } = await client
        .from('suggestion_opt_ins')
        .insert({ user_id: userId });
      expect(error).toBeNull();
    }
    const { origin } = new URL(baseURL!);
    const ownerDevice = await deviceOf(browser, origin, owner);
    const editorDevice = await deviceOf(browser, origin, editor);

    try {
      const ownerPage = await ownerDevice.newPage();
      const ownerApp = on(ownerPage);
      const photo = await itemPhoto(ownerPage, testInfo.outputPath('coin.png'));
      await ownerApp.categories.do.open(collection);
      const owned = ownerApp.catalogue.card('Wappen');
      await owned.do.uploadPhoto(photo);
      await expect(owned.locators.images).toBeVisible({
        timeout: PHOTO_ARRIVES,
      });

      const page = await editorDevice.newPage();
      const app = on(page);
      const { locators, do: act } = app.suggestions;
      const asked = await answerSuggest(page, { json: {} });
      await app.categories.do.open(collection);
      await expect(app.catalogue.card('Wappen').locators.images).toBeVisible();
      // Asked on opening too: an answer from after the revocation would name it before anything is pressed.
      const permitted = page.waitForResponse('**/rpc/suggestion_blocker');
      await app.catalogue.card('Wappen').do.edit();
      await expect(app.suggestions()).toContainText('to Cloudflare');
      await (await permitted).finished();
      await unshare(owner.token, shareId);
      const refused = page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          response.url().includes('/storage/v1/object/') &&
          !response.ok(),
      );
      await act.suggest();

      await refused;
      await expect(locators.blocked).toContainText('you may no longer edit it');
      await expect(locators.failures).toHaveCount(0);
      expect(asked).toEqual([]);
    } finally {
      await ownerDevice.close();
      await editorDevice.close();
      await removeAccounts([owner, editor]);
    }
  });

  test('send a photo an editor added as the setting of the owner says, whatever that of the editor', async ({
    on,
    browser,
    baseURL,
  }, testInfo) => {
    const { origin } = new URL(baseURL!);
    const owner = await newCollector('asking-owner');
    const editor = await newCollector('adding-editor');
    const collection = uniqueName('Mitbringsel');
    const categoryId = await newCollection(owner, collection);
    await share({
      token: owner.token,
      categoryId,
      invitedEmail: editor.email,
      role: 'editor',
    });
    const { error } = await owner.client
      .from('suggestion_opt_ins')
      .insert({ user_id: owner.userId });
    expect(error).toBeNull();
    const [ownerDevice, editorDevice] = [
      await deviceOf(browser, origin, owner),
      await deviceOf(browser, origin, editor),
    ];

    try {
      const answer = {
        json: {
          title: 'Reichsadler',
          other_titles: [],
          place: '',
          tags: [],
          text: '',
        },
      };
      const editorPage = await editorDevice.newPage();
      const editorApp = on(editorPage);
      const editorAsked = await answerSuggest(editorPage, answer);
      const photo = await itemPhoto(
        editorPage,
        testInfo.outputPath('coin.png'),
      );
      await editorApp.categories.do.open(collection);
      const card = editorApp.catalogue.card('Wappen');
      await card.do.uploadPhoto(photo);
      await expect(card.locators.images).toBeVisible({
        timeout: PHOTO_ARRIVES,
      });

      const page = await ownerDevice.newPage();
      const app = on(page);
      const { suggestions } = app;
      const asked = await answerSuggest(page, answer);
      await app.categories.do.open(collection);
      await expect(app.catalogue.card('Wappen').locators.images).toBeVisible();
      await app.catalogue.card('Wappen').do.edit();
      await suggestions.do.suggest();
      await expect(suggestions.locators.chips.titles).toContainText([
        'Reichsadler',
      ]);
      expect(asked).toEqual(['POST']);

      // Now the other way round: the editor's on, the owner's off.
      const { error: onError } = await editor.client
        .from('suggestion_opt_ins')
        .insert({ user_id: editor.userId });
      expect(onError).toBeNull();
      const { error: offError } = await owner.client
        .from('suggestion_opt_ins')
        .delete()
        .eq('user_id', owner.userId);
      expect(offError).toBeNull();
      await suggestions.do.suggest();
      await expect(suggestions.locators.blocked).toBeVisible();
      expect(asked).toEqual(['POST']);

      await editorApp.categories.do.open(collection);
      await card.do.edit();
      const { blocked, buttons } = editorApp.suggestions.locators;
      await expect(blocked).toContainText(
        "The collection's owner has not turned on",
      );
      await expect(buttons.suggest).toHaveAttribute('aria-disabled', 'true');
      expect(editorAsked).toEqual([]);
    } finally {
      await ownerDevice.close();
      await editorDevice.close();
      await removeAccounts([owner, editor]);
    }
  });
});
