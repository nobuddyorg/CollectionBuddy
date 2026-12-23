import type { createCategory } from './categories';
import { UNIQUE_VIOLATION } from './writeWithRetry';

const NAME_ATTEMPTS = 5;

/** Asks for another name when one is held by a collection this page never loaded: another tab's, or a failed import's remains. */
export async function createImportedCategory(
  createCategoryRow: typeof createCategory,
  nameApartFrom: (refusedNames: string[]) => string,
) {
  const refusedNames: string[] = [];
  for (;;) {
    const name = nameApartFrom([...refusedNames]);
    const created = await createCategoryRow(name);
    refusedNames.push(name);
    const nameTaken = created.error?.code === UNIQUE_VIOLATION;
    if (!nameTaken || refusedNames.length === NAME_ATTEMPTS) return created;
  }
}
