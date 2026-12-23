import { type Locator, type Page } from '@playwright/test';

interface Lookup {
  (): Locator;
  do: {
    again(): Promise<void>;
    addAsNewEntry(): Promise<void>;
    cancelIndexing(): Promise<void>;
    choosePhoto(file: string): Promise<void>;
    close(): Promise<void>;
    indexNow(): Promise<void>;
    /** "Open" on the card with this title. */
    open(title: string): Promise<void>;
  };
  locators: {
    buttons: {
      again: Locator;
      addAsNew: Locator;
      cancelIndexing: Locator;
      close: Locator;
      indexNow: Locator;
    };
    /** The touch screen's camera control; absent elsewhere. */
    cameraInput: Locator;
    fileInput: Locator;
    failed: Locator;
    /** How many photos are not indexed yet, or that all are. */
    indexCount: Locator;
    /** Why the last run stopped, under its alert. */
    indexError: Locator;
    indexOutcome: Locator;
    indexProgress: Locator;
    matches: Locator;
    matchTitles: Locator;
    /** The dialog's box: the whole screen on a phone. */
    panel: Locator;
    photo: Locator;
    /** The answer; its `data-result` is strong, similar or nothing. */
    result: Locator;
    /** With an answer: how many photos it could not have found. */
    unindexed: Locator;
    working: Locator;
  };
}

/** "Do I already have this?": the dialog beside the search, from the photo to the matching entries. */
export function initLookup(page: Page): Lookup {
  const root = page.getByTestId('lookup');
  const locators = {
    buttons: {
      again: root.getByTestId('lookup-again'),
      addAsNew: root.getByTestId('lookup-add-new'),
      cancelIndexing: root.getByTestId('lookup-index-cancel'),
      close: page.getByTestId('dialog-close'),
      indexNow: root.getByTestId('lookup-index-start'),
    },
    cameraInput: root.getByTestId('lookup-take-photo'),
    fileInput: root.getByTestId('lookup-choose-photo'),
    failed: root.getByTestId('lookup-failed'),
    indexCount: root.getByTestId('lookup-index-count'),
    indexError: root.getByTestId('lookup-index-error'),
    indexOutcome: root.getByTestId('lookup-index-outcome'),
    indexProgress: root.getByTestId('lookup-index-progress'),
    matches: root.getByTestId('lookup-match'),
    matchTitles: root.getByTestId('lookup-match-title'),
    panel: page.getByTestId('dialog-panel').filter({ has: root }),
    photo: root.getByTestId('lookup-photo'),
    result: root.getByTestId('lookup-result'),
    unindexed: root.getByTestId('lookup-unindexed'),
    working: root.getByTestId('lookup-working'),
  };
  const interactions = {
    again: async () => {
      await locators.buttons.again.click();
    },
    addAsNewEntry: async () => {
      await locators.buttons.addAsNew.click();
    },
    cancelIndexing: async () => {
      await locators.buttons.cancelIndexing.click();
    },
    choosePhoto: async (file: string) => {
      await locators.fileInput.setInputFiles(file);
    },
    close: async () => {
      await locators.buttons.close.click();
    },
    indexNow: async () => {
      await locators.buttons.indexNow.click();
    },
    open: async (title: string) => {
      await locators.matches
        .filter({ hasText: title })
        .getByTestId('lookup-open')
        .click();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}
