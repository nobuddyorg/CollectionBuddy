import { type Page } from '@playwright/test';

import { initAccountMenu } from './account-menu';
import { initAppError, initNotFound } from './app-error';
import { initCatalogue } from './catalogue';
import { initCategoryPanel } from './category-panel';
import { initBackgroundRemovalReview } from './background-removal';
import { initBlurReview } from './blur-review';
import { initConfirm, initImageViewer, initToast } from './dialogs';
import { initEntryForm } from './entry-form';
import { initHelp } from './help';
import { initLoadError } from './load-error';
import { initLoginPage } from './login';
import { initLookup } from './lookup';
import { initMap } from './map';
import { initPrivacyPage } from './privacy';
import { initSharingPanel } from './sharing';
import { initSuggestions } from './suggestions';

/** Getters, so a spec that wants one screen builds only that screen's locators. */
export type PageTree = ReturnType<typeof createPageTree>;

export function createPageTree(page: Page) {
  return {
    get account() {
      return initAccountMenu(page);
    },
    get appError() {
      return initAppError(page);
    },
    get catalogue() {
      return initCatalogue(page);
    },
    get categories() {
      return initCategoryPanel(page);
    },
    get backgroundRemoval() {
      return initBackgroundRemovalReview(page);
    },
    get blurReview() {
      return initBlurReview(page);
    },
    get confirm() {
      return initConfirm(page);
    },
    get form() {
      return initEntryForm(page);
    },
    get notFound() {
      return initNotFound(page);
    },
    get help() {
      return initHelp(page);
    },
    get collectionsLoadError() {
      return initLoadError(page, 'collections');
    },
    get entriesLoadError() {
      return initLoadError(page, 'entries');
    },
    get login() {
      return initLoginPage(page);
    },
    get lookup() {
      return initLookup(page);
    },
    get map() {
      return initMap(page);
    },
    get privacy() {
      return initPrivacyPage(page);
    },
    get sharing() {
      return initSharingPanel(page);
    },
    get suggestions() {
      return initSuggestions(page);
    },
    get toast() {
      return initToast(page);
    },
    get viewer() {
      return initImageViewer(page);
    },
  };
}
