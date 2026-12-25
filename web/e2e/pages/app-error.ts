import { type Locator, type Page } from '@playwright/test';

interface AppError {
  (): Locator;
  do: {
    reload(): Promise<void>;
  };
  locators: {
    buttons: {
      reload: Locator;
    };
  };
}

interface NotFound {
  (): Locator;
  locators: { home: Locator };
}

/** The page an address the app does not have gets. */
export function initNotFound(page: Page): NotFound {
  const root = page.getByTestId('not-found');
  return Object.assign(() => root, {
    locators: { home: root.getByTestId('not-found-home') },
  });
}

/** The screen the app's error boundary shows in place of a page that failed to render. */
export function initAppError(page: Page): AppError {
  const root = page.getByTestId('app-error');
  const locators = {
    buttons: {
      reload: root.getByTestId('app-error-reload'),
    },
  };
  const interactions = {
    reload: async () => {
      await locators.buttons.reload.click();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}
