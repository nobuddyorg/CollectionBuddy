import { type Locator, type Page } from '@playwright/test';

interface EntryForm {
  (): Locator;
  do: {
    addTag(tag: string, key?: 'Enter' | ','): Promise<void>;
    cancel(): Promise<void>;
    close(): Promise<void>;
    fill(fields: { title?: string; description?: string }): Promise<void>;
    pickPlace(query: string): Promise<void>;
    removeLastTag(): Promise<void>;
    removeTag(tag: string): Promise<void>;
    /** Scrolls the form in its dialog, as a finger would. */
    scrollBy(pixels: number): Promise<void>;
    submit(): Promise<void>;
    /** Types into the tag field without adding anything, so the collection's matching tags open. */
    typeTag(text: string): Promise<void>;
  };
  locators: {
    buttons: {
      cancel: Locator;
      close: Locator;
      submit: Locator;
    };
    inputs: {
      description: Locator;
      place: Locator;
      tags: Locator;
      title: Locator;
    };
    /** The photo a new entry will get, shown above its fields. */
    attachedPhoto: Locator;
    /** The dialog's box: for a new entry the whole screen on a phone. */
    panel: Locator;
    placeOptions: Locator;
    /** The collection's tags on offer under the tag field. */
    tagOptions: Locator;
    tags: Locator;
    texts: {
      placeError: Locator;
    };
  };
  /** One tag chip, by the tag it carries. */
  tag(tag: string): Locator;
}

export function initEntryForm(page: Page): EntryForm {
  const root = page.getByTestId('item-title');
  const locators = {
    buttons: {
      cancel: page.getByTestId('item-cancel'),
      // The creation form has no Cancel of its own; only the modal's close.
      close: page.getByTestId('dialog-close'),
      submit: page.getByTestId('item-submit'),
    },
    inputs: {
      description: page.getByTestId('item-description'),
      place: page.getByTestId('item-place'),
      tags: page.getByTestId('item-tags'),
      title: page.getByTestId('item-title'),
    },
    attachedPhoto: page.getByTestId('item-create-photo'),
    panel: page.getByTestId('dialog-panel').filter({ has: root }),
    placeOptions: page.getByTestId('place-option'),
    tagOptions: page.getByTestId('tag-option'),
    tags: page.getByTestId('tag-chip'),
    texts: {
      placeError: page.getByTestId('place-error'),
    },
  };
  const tag = (name: string) => locators.tags.filter({ hasText: name });
  const interactions = {
    addTag: async (name: string, key: 'Enter' | ',' = 'Enter') => {
      await locators.inputs.tags.fill(name);
      await locators.inputs.tags.press(key);
    },
    cancel: async () => {
      await locators.buttons.cancel.click();
    },
    close: async () => {
      await locators.buttons.close.click();
    },
    fill: async (fields: { title?: string; description?: string }) => {
      if (fields.title !== undefined) {
        await locators.inputs.title.fill(fields.title);
      }
      if (fields.description !== undefined) {
        await locators.inputs.description.fill(fields.description);
      }
    },
    pickPlace: async (query: string) => {
      await locators.inputs.place.fill(query);
      await locators.placeOptions.first().click();
    },
    removeLastTag: async () => {
      await locators.inputs.tags.press('Backspace');
    },
    removeTag: async (name: string) => {
      await tag(name).getByTestId('remove-tag').click();
    },
    scrollBy: async (pixels: number) => {
      await root.hover();
      await page.mouse.wheel(0, pixels);
    },
    submit: async () => {
      await locators.buttons.submit.click();
    },
    typeTag: async (text: string) => {
      await locators.inputs.tags.fill(text);
    },
  };
  return Object.assign(() => root, { locators, do: interactions, tag });
}
