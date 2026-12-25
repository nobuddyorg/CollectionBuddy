import { expect, type Locator, type Page } from '@playwright/test';

// Extensions spelled out: scripts/lighthouse-collector.ts loads this file under plain Node, which resolves no bare paths.
import { initConfirm } from './dialogs.ts';
import { initEntryForm } from './entry-form.ts';

interface Catalogue {
  (): Locator;
  do: {
    addEntry(title: string, description?: string): Promise<void>;
    choosePageSize(size: 6 | 9 | 12 | 24): Promise<void>;
    clearSearch(): Promise<void>;
    /** × on the place chip: every place again. */
    clearPlaceFilter(): Promise<void>;
    clearTagFilter(): Promise<void>;
    removeEntry(title: string): Promise<void>;
    removeEntryByKeyboard(title: string): Promise<void>;
    openEntryForm(): Promise<void>;
    openMap(): Promise<void>;
    /** "Do I already have this?", offered only once the lookup is on. */
    openLookup(): Promise<void>;
    search(term: string): Promise<void>;
    waitForCardsSettled(): Promise<void>;
  };
  locators: {
    buttons: {
      newEntry: Locator;
      openMap: Locator;
      openLookup: Locator;
      clearSearch: Locator;
      clearSearchFromEmptyState: Locator;
      nextPage: Locator;
      previousPage: Locator;
      pageNumbers: Locator;
    };
    cards: Locator;
    /** Every title on the page, in the order the grid shows them. */
    cardTitles: Locator;
    inputs: {
      search: Locator;
    };
    pagination: Locator;
    /** The entries-per-page choice beside the pager. */
    pageSize: Locator;
    /** The chip saying the list is narrowed to one place, and that place. */
    placeFilter: { chip: Locator; name: Locator };
    tagFilter: { chip: Locator; name: Locator };
    texts: {
      emptyTitle: Locator;
      /** On a phone, why New entry cannot be pressed. */
      newEntryUnavailable: Locator;
      searchStatus: Locator;
    };
  };
  /** One card, found by the title it shows. */
  card(title: string): CatalogueCard;
}

interface CatalogueCard {
  (): Locator;
  do: {
    delete(): Promise<void>;
    edit(): Promise<void>;
    openImage(): Promise<void>;
    /** Presses the card's chip for this tag, narrowing the list to it. */
    selectTag(tag: string): Promise<void>;
    /** Several paths are one pick, as the file chooser would hand them over. */
    uploadPhoto(files: string | string[]): Promise<void>;
    /** The camera control, offered on touch devices only. */
    takePhoto(file: string): Promise<void>;
  };
  locators: {
    buttons: {
      delete: Locator;
      edit: Locator;
      deleteImage: Locator;
      openImage: Locator;
    };
    cameraInput: Locator;
    description: Locator;
    /** Shows the whole of a description the card cuts, and two lines of it again. */
    descriptionToggle: Locator;
    images: Locator;
    place: Locator;
    tags: Locator;
    title: Locator;
    uploadInput: Locator;
  };
}

function initCard(root: Locator): CatalogueCard {
  const locators = {
    buttons: {
      delete: root.getByTestId('delete-entry'),
      edit: root.getByTestId('edit-entry'),
      deleteImage: root.getByTestId('delete-image'),
      openImage: root.getByTestId('open-image'),
    },
    cameraInput: root.getByTestId('take-photo').first(),
    description: root.getByTestId('item-card-description'),
    descriptionToggle: root.getByTestId('item-card-description-toggle'),
    images: root.getByTestId('item-image'),
    place: root.getByTestId('item-card-place'),
    tags: root.getByTestId('item-card-tag'),
    title: root.getByTestId('item-card-title'),
    uploadInput: root.getByTestId('upload-photo').first(),
  };
  const interactions = {
    delete: async () => {
      await locators.buttons.delete.click();
    },
    edit: async () => {
      await locators.buttons.edit.click();
    },
    openImage: async () => {
      await locators.buttons.openImage.first().click();
    },
    selectTag: async (tag: string) => {
      await locators.tags.filter({ hasText: tag }).click();
    },
    uploadPhoto: async (files: string | string[]) => {
      await locators.uploadInput.setInputFiles(files);
    },
    takePhoto: async (file: string) => {
      await locators.cameraInput.setInputFiles(file);
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}

export function initCatalogue(page: Page): Catalogue {
  const root = page.getByTestId('app-root');
  const pagination = root.getByTestId('pagination');
  const locators = {
    buttons: {
      newEntry: root.getByTestId('new-entry'),
      openMap: root.getByTestId('open-map'),
      openLookup: root.getByTestId('open-lookup'),
      clearSearch: root.getByTestId('search-clear'),
      clearSearchFromEmptyState: root.getByTestId('empty-clear-search'),
      nextPage: pagination.getByTestId('page-next'),
      previousPage: pagination.getByTestId('page-previous'),
      pageNumbers: pagination.getByTestId('page-number'),
    },
    cards: root.getByTestId('item-card'),
    cardTitles: root.getByTestId('item-card-title'),
    inputs: {
      search: root.getByTestId('search-input'),
    },
    pagination,
    pageSize: root.getByTestId('page-size'),
    placeFilter: {
      chip: root.getByTestId('place-filter'),
      name: root.getByTestId('place-filter-name'),
    },
    tagFilter: {
      chip: root.getByTestId('tag-filter'),
      name: root.getByTestId('tag-filter-name'),
    },
    texts: {
      emptyTitle: root.getByTestId('empty-title'),
      newEntryUnavailable: root.getByTestId('new-entry-unavailable'),
      searchStatus: root.getByTestId('search-status'),
    },
  };
  const card = (title: string) =>
    initCard(locators.cards.filter({ hasText: title }));
  const confirm = initConfirm(page);
  const form = initEntryForm(page);
  const interactions = {
    addEntry: async (title: string, description?: string) => {
      await locators.buttons.newEntry.click();
      await form.do.fill({ title, description });
      await form.do.submit();
      await expect(card(title)()).toBeVisible();
    },
    choosePageSize: async (size: 6 | 9 | 12 | 24) => {
      await locators.pageSize.getByTestId(`page-size-${size}`).click();
    },
    clearSearch: async () => {
      await locators.buttons.clearSearch.click();
    },
    clearPlaceFilter: async () => {
      await root.getByTestId('place-filter-clear').click();
      await expect(locators.placeFilter.chip).toHaveCount(0);
    },
    clearTagFilter: async () => {
      await root.getByTestId('tag-filter-clear').click();
      await expect(locators.tagFilter.chip).toHaveCount(0);
    },
    // Answers the confirmation too: an action spanning two screens belongs to the one that starts it.
    removeEntry: async (title: string) => {
      await card(title).do.delete();
      await confirm.do.accept();
      await expect(card(title)()).toHaveCount(0);
    },
    // The confirmation opens on Cancel, so Tab reaches Confirm.
    removeEntryByKeyboard: async (title: string) => {
      await card(title).locators.buttons.delete.focus();
      await page.keyboard.press('Enter');
      await expect(confirm.locators.buttons.cancel).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(confirm.locators.buttons.accept).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(card(title)()).toHaveCount(0);
    },
    openEntryForm: async () => {
      await locators.buttons.newEntry.click();
    },
    openMap: async () => {
      await locators.buttons.openMap.click();
    },
    openLookup: async () => {
      await locators.buttons.openLookup.click();
    },
    search: async (term: string) => {
      await locators.inputs.search.fill(term);
    },
    // Cards fade in (.fade-up, 500ms); axe samples contrast mid-fade as a false positive unless settled.
    waitForCardsSettled: async () => {
      await expect(locators.cards.first()).toHaveCSS('opacity', '1');
      for (const oneCard of await locators.cards.all()) {
        await expect(oneCard).toHaveCSS('opacity', '1');
      }
    },
  };
  return Object.assign(() => root, { locators, do: interactions, card });
}
