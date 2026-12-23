import { describe, expect, it, vi } from 'vitest';

import { createImportedCategory } from './createImportedCategory';
import type { CreateCategoryRow } from './importCategory.test-support';

const NAME_TAKEN = { code: '23505', message: 'duplicate key value' };

/** Refuses every name in `taken`, as the unique index on the owner's names does. */
function createRowUnless(taken: string[]) {
  const createRow = vi.fn(async (name: string) =>
    taken.includes(name)
      ? { data: null, error: NAME_TAKEN }
      : { data: { id: 'new', name }, error: null },
  );
  return {
    createRow,
    createCategoryRow: createRow as unknown as NonNullable<CreateCategoryRow>,
  };
}

const numbered = (refusedNames: string[]) => `Coins ${refusedNames.length + 1}`;

describe('createImportedCategory', () => {
  it('creates the category under the first name when nothing holds it', async () => {
    const { createRow, createCategoryRow } = createRowUnless([]);

    const { data } = await createImportedCategory(createCategoryRow, numbered);

    expect(data).toMatchObject({ name: 'Coins 1' });
    expect(createRow).toHaveBeenCalledOnce();
  });

  it('asks for a name apart from every one refused so far', async () => {
    const { createCategoryRow } = createRowUnless(['Coins 1', 'Coins 2']);
    const nameApartFrom = vi.fn(numbered);

    const { data, error } = await createImportedCategory(
      createCategoryRow,
      nameApartFrom,
    );

    expect(error).toBeNull();
    expect(data).toMatchObject({ name: 'Coins 3' });
    expect(nameApartFrom.mock.calls).toEqual([
      [[]],
      [['Coins 1']],
      [['Coins 1', 'Coins 2']],
    ]);
  });

  it('gives up after five names, reporting the refusal', async () => {
    const { createRow, createCategoryRow } = createRowUnless(
      Array.from({ length: 9 }, (_, index) => `Coins ${index + 1}`),
    );

    const { error } = await createImportedCategory(createCategoryRow, numbered);

    expect(error).toBe(NAME_TAKEN);
    expect(createRow).toHaveBeenCalledTimes(5);
  });

  it('tries no other name when the refusal is not about the name', async () => {
    const refusal = { code: 'PT507', message: 'quota reached' };
    const createRow = vi.fn(async () => ({ data: null, error: refusal }));

    const { error } = await createImportedCategory(
      createRow as unknown as NonNullable<CreateCategoryRow>,
      numbered,
    );

    expect(error).toBe(refusal);
    expect(createRow).toHaveBeenCalledOnce();
  });
});
