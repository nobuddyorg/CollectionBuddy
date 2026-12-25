import { randomUUID } from 'node:crypto';

import { adminApi, freshCollector } from '../collectors';
import { SEED } from '../fixtures';
import { apiAs } from './helpers';

// New accounts each time: a count outlasts a run, and deleting the account is what takes it back.
export async function newCollectors() {
  const collector = (role: string) =>
    freshCollector(
      `e2e-suggest-${role}-${randomUUID()}@collectionbuddy.test`,
      SEED.accountDeletion.password,
    );
  return { owner: await collector('owner'), other: await collector('other') };
}

export async function removeAccounts(accounts: { userId: string }[]) {
  for (const { userId } of accounts) {
    const { error } = await adminApi().auth.admin.deleteUser(userId);
    if (error) throw error;
  }
}

export type Account = { token: string; userId: string };

export async function setSwitch({ token, userId }: Account, on: boolean) {
  const optIns = apiAs(token).from('suggestion_opt_ins');
  const { error } = on
    ? await optIns.insert({ user_id: userId })
    : await optIns.delete().eq('user_id', userId);
  if (error) throw error;
}

export async function newCollection({ token }: Account, name: string) {
  const { data, error } = await apiAs(token)
    .from('categories')
    .insert({ name })
    .select('id')
    .single<{ id: string }>();
  if (error) throw error;
  return data.id;
}

/** A collection of each account's own, its switch on. */
export async function collectionsWithSwitchesOn(...accounts: Account[]) {
  const ids: string[] = [];
  for (const account of accounts) {
    await setSwitch(account, true);
    ids.push(await newCollection(account, 'suggestions'));
  }
  return ids;
}
