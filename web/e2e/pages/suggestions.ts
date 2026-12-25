import { type Locator, type Page } from '@playwright/test';

interface Suggestions {
  (): Locator;
  do: {
    choosePhoto(file: string): Promise<void>;
    /** Picks the photo in this place, counted from one, among those the entry has. */
    chooseStoredPhoto(position: number): Promise<void>;
    /** Takes back what a tap put in place of the entry's title or place. */
    goBackToPlace(): Promise<void>;
    goBackToTitle(): Promise<void>;
    removePhoto(): Promise<void>;
    suggest(): Promise<void>;
    useAll(): Promise<void>;
    usePlace(place: string): Promise<void>;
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
      /** The place and the title a tap replaced, to go back to. */
      previousPlace: Locator;
      previousTitle: Locator;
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
    /** The box of what replaces nothing. */
    adds: Locator;
    /** The box of titles that replace the form's own, or of several for an empty one. */
    names: Locator;
    /** The same for places. */
    places: Locator;
    /** One choice for each photo the entry has, where it has several. */
    photoChoices: Locator;
    /** How many suggestions are left today, or that none are. */
    quota: Locator;
    /** That none are left today, and when they start again. */
    spent: Locator;
    status: Locator;
    /** The entry's one photo, shown as the one that is read. */
    storedPhoto: Locator;
  };
  /** The mark on a tag the collection does not have yet. */
  newMark(tag: string): Locator;
}

/** The entry form's photo, new or stored, and what is suggested from it, above the fields. */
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
      previousPlace: root.getByTestId('suggestion-place-before'),
      previousTitle: root.getByTestId('suggestion-title-before'),
      tags: root.getByTestId('suggestion-tag'),
      text: root.getByTestId('suggestion-text'),
      titles: root.getByTestId('suggestion-title'),
    },
    blocked: root.getByTestId('suggestions-blocked'),
    failures: root.getByTestId('suggestions-failure'),
    fileInput: root.getByTestId('suggestions-choose-photo'),
    adds: root.getByTestId('suggestions-add'),
    names: root.getByTestId('suggestion-names'),
    places: root.getByTestId('suggestion-places'),
    photoChoices: root.getByTestId('suggestions-photo-choice'),
    quota: root.getByTestId('suggestions-quota'),
    spent: root.getByTestId('suggestions-spent'),
    status: root.getByTestId('suggestions-status'),
    storedPhoto: root.getByTestId('suggestions-stored-photo'),
  };
  const tagChip = (tag: string) => locators.chips.tags.filter({ hasText: tag });
  const interactions = {
    choosePhoto: async (file: string) => {
      await locators.fileInput.setInputFiles(file);
    },
    chooseStoredPhoto: async (position: number) => {
      // Forced: the radio itself is hidden, its label the photo.
      await locators.photoChoices.nth(position - 1).check({ force: true });
    },
    goBackToPlace: async () => {
      await locators.chips.previousPlace.click();
    },
    goBackToTitle: async () => {
      await locators.chips.previousTitle.click();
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
    usePlace: async (place: string) => {
      await locators.chips.place.filter({ hasText: place }).click();
    },
    useTag: async (tag: string) => {
      await tagChip(tag).click();
    },
    useTitle: async (title: string) => {
      await locators.chips.titles.filter({ hasText: title }).click();
    },
  };
  const newMark = (tag: string) => tagChip(tag).getByTestId('suggestion-mark');
  return Object.assign(() => root, { locators, do: interactions, newMark });
}
