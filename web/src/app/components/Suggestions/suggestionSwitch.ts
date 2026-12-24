import {
  optIntoSuggestions,
  optOutOfSuggestions,
  readSuggestionOptIn,
} from '../../data/suggestionOptIn';
import { storageOwner } from '../../userDataKeys';

type Position = 'on' | 'off';

/** `unknown` until the database answered, `unreadable` when it did not; both count as off. */
export type SwitchState = Position | 'unknown' | 'unreadable';

type AccountSwitch = {
  userId: string;
  /** What the menu shows: ahead of the database while a change is saved. */
  shown: SwitchState;
  /** What the database last said. */
  saved: Position | 'unknown';
  saving: boolean;
  /** The read whose answer still counts: none once the person changes the switch, so an older answer does not undo that. */
  awaitedRead: symbol | null;
};

let account: AccountSwitch | null = null;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

const positionOf = (optedIn: boolean): Position => (optedIn ? 'on' : 'off');

/** The switch of the account this browser's data belongs to; another one's is dropped, even where another tab signed in. */
function currentSwitch(): AccountSwitch | null {
  const userId = storageOwner();
  if (userId === null) return null;
  if (account?.userId !== userId) {
    account = {
      userId,
      shown: 'unknown',
      saved: 'unknown',
      saving: false,
      awaitedRead: null,
    };
  }
  return account;
}

export function subscribeToSwitch(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const readSwitch = (): SwitchState =>
  currentSwitch()?.shown ?? 'unknown';

/** Leaves nothing of the account's choice in this tab. */
export function forgetSwitch(): void {
  account = null;
  notify();
}

/** Asks the database; an answer known before outlives a failed read, since nothing is sent without asking again. */
export async function loadSwitch(): Promise<void> {
  const mine = currentSwitch();
  if (!mine || mine.saving) return;
  const read = Symbol();
  mine.awaitedRead = read;
  const { data, error } = await readSuggestionOptIn(mine.userId);
  if (mine.awaitedRead !== read) return;
  if (error !== null) {
    console.error('reading whether suggestions are on failed', error);
    if (mine.saved === 'unknown') mine.shown = 'unreadable';
  } else {
    mine.saved = positionOf(data);
    mine.shown = mine.saved;
  }
  notify();
}

/** Shows the change at once and saves it, one request at a time and the last word winning; answers whether that worked. */
export async function changeSwitch(optedIn: boolean): Promise<boolean> {
  const mine = currentSwitch();
  if (!mine) return false;
  mine.shown = positionOf(optedIn);
  mine.awaitedRead = null;
  notify();
  // The save already running goes on to this one.
  if (mine.saving) return true;
  mine.saving = true;
  while (mine.shown !== mine.saved) {
    const wanted = positionOf(mine.shown === 'on');
    const save = wanted === 'on' ? optIntoSuggestions : optOutOfSuggestions;
    const { error } = await save(mine.userId);
    // Signed out meanwhile: nobody is left to tell.
    if (account !== mine) return true;
    if (error) {
      console.error('saving whether suggestions are on failed', error);
      mine.shown = mine.saved;
      // The request may have arrived all the same, so only the database can say.
      mine.saved = 'unknown';
      mine.saving = false;
      notify();
      void loadSwitch();
      return false;
    }
    mine.saved = wanted;
  }
  mine.saving = false;
  return true;
}
