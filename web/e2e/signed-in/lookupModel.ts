import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, type Page } from '@playwright/test';

import type { PageTree } from '../pages';

const MODEL = '**/models/dinov2-small-int8.onnx';
// DINOv2's input and output, its fingerprint the photo's mean colour: built with onnx.helper (GlobalAveragePool, MatMul).
const MEAN_COLOUR_MODEL = readFileSync(
  resolve(process.cwd(), 'e2e/fixtures/mean-colour.onnx'),
);

/** The lookup runs for real, in the photo worker and against the database; only the 24 MB model is swapped for this stand-in. */
export async function serveStandInModel(page: Page) {
  await page.context().route(MODEL, (route) =>
    route.fulfill({
      body: MEAN_COLOUR_MODEL,
      contentType: 'application/octet-stream',
    }),
  );
}

export async function turnOnLookup(app: PageTree, page: Page) {
  await app.account.do.open();
  await app.account.do.toggleLookup();
  await expect(app.account.locators.lookup.toggle).toBeChecked();
  await page.keyboard.press('Escape');
}
