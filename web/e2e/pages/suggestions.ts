import { type Locator, type Page } from '@playwright/test';

interface Suggestions {
  (): Locator;
  do: {
    choosePhoto(file: string): Promise<void>;
    removePhoto(): Promise<void>;
    suggest(): Promise<void>;
    useAll(): Promise<void>;
    useTag(tag: string): Promise<void>;
    /** Taps the name with this text: the only one, one of several, or one to swap to. */
    useTitle(title: string): Promise<void>;
  };
  locators: {
    buttons: {
      removePhoto: Locator;
      suggest: Locator;
      useAll: Locator;
    };
    chips: {
      place: Locator;
      tags: Locator;
      text: Locator;
      /** Each name on offer, best first. */
      titles: Locator;
    };
    /** That no photo may be sent from this collection, and why. */
    blocked: Locator;
    /** Why a source gave no suggestions. */
    failures: Locator;
    fileInput: Locator;
    /** The box around several names; absent around a lone one. */
    names: Locator;
    /** How many suggestions are left today, or that none are. */
    quota: Locator;
    /** That none are left today, and when they start again. */
    spent: Locator;
    status: Locator;
  };
  /** The mark on a tag the collection does not have yet. */
  newMark(tag: string): Locator;
}

/** The new-entry form's photo and what is suggested from it, above the fields. */
export function initSuggestions(page: Page): Suggestions {
  const root = page.getByTestId('suggestions');
  const locators = {
    buttons: {
      removePhoto: root.getByTestId('suggestions-remove-photo'),
      suggest: root.getByTestId('suggestions-suggest'),
      useAll: root.getByTestId('suggestions-use-all'),
    },
    chips: {
      place: root.getByTestId('suggestion-place'),
      tags: root.getByTestId('suggestion-tag'),
      text: root.getByTestId('suggestion-text'),
      titles: root.getByTestId('suggestion-title'),
    },
    blocked: root.getByTestId('suggestions-blocked'),
    failures: root.getByTestId('suggestions-failure'),
    fileInput: root.getByTestId('suggestions-choose-photo'),
    names: root.getByTestId('suggestion-names'),
    quota: root.getByTestId('suggestions-quota'),
    spent: root.getByTestId('suggestions-spent'),
    status: root.getByTestId('suggestions-status'),
  };
  const tagChip = (tag: string) => locators.chips.tags.filter({ hasText: tag });
  const interactions = {
    choosePhoto: async (file: string) => {
      await locators.fileInput.setInputFiles(file);
    },
    removePhoto: async () => {
      await locators.buttons.removePhoto.click();
    },
    suggest: async () => {
      await locators.buttons.suggest.click();
    },
    useAll: async () => {
      await locators.buttons.useAll.click();
    },
    useTag: async (tag: string) => {
      await tagChip(tag).click();
    },
    useTitle: async (title: string) => {
      await locators.chips.titles.filter({ hasText: title }).click();
    },
  };
  const newMark = (tag: string) => tagChip(tag).getByTestId('suggestion-new');
  return Object.assign(() => root, { locators, do: interactions, newMark });
}
