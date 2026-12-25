import { resolve } from 'node:path';

const AUTH_DIRECTORY = resolve(process.cwd(), '.e2e-auth');

/** Where signed-in.setup.ts leaves the session for the browser to pick up. */
export const AUTH_STATE_PATH = resolve(AUTH_DIRECTORY, 'signed-in.json');

/** Ids and access tokens of both users, for tests that check cross-user RLS directly. */
export const CONTEXT_PATH = resolve(AUTH_DIRECTORY, 'context.json');

/** Where signed-in.setup.ts leaves the second collector's session. */
export const OTHER_AUTH_STATE_PATH = resolve(
  AUTH_DIRECTORY,
  'signed-in-other.json',
);

export type SeedContext = {
  userId: string;
  token: string;
  otherUserId: string;
  otherToken: string;
};

type SeedItem = {
  category: string;
  title: string;
  description: string;
  place: string | null;
  place_lat: number | null;
  place_lng: number | null;
  tags: readonly string[];
};

const UNPLACED = { place: null, place_lat: null, place_lng: null } as const;

/** One entry apiece, so opening a collection has a card to wait for. */
const BASELINE_ITEMS: SeedItem[] = [
  'Etikett',
  'Bildergalerie',
  'Rückgängig',
  'Pannenwerkstatt',
  'Fotoalbum',
  'Depot',
  'Dunkelkammer',
  'Tauschkiste',
  'Freisteller',
  'Unschärfe',
  'Kamerafach',
  'Nachlese',
].map((category) => ({
  category,
  title: `${category}stück`,
  description: 'Bleibt liegen, damit die Sammlung nie leer ist.',
  ...UNPLACED,
  tags: [],
}));

/** Two more than the grid's page of nine, so page two is not one leftover. */
const PAGING_ITEMS: SeedItem[] = Array.from({ length: 11 }, (_, index) => ({
  category: 'Schaukasten',
  title: `Schaustück ${String(index + 1).padStart(2, '0')}`,
  description: 'Füllt den Schaukasten über eine Seite hinaus.',
  ...UNPLACED,
  tags: [],
}));

/** One more than a page, so page two holds a single entry that a delete can empty. */
const SORTING_ITEMS: SeedItem[] = Array.from({ length: 10 }, (_, index) => ({
  category: 'Sortierkasten',
  title: `Sortierstück ${String(index + 1).padStart(2, '0')}`,
  description: 'Füllt den Sortierkasten um eines über eine Seite hinaus.',
  ...UNPLACED,
  tags: [],
}));

export const SEED = {
  email: 'e2e@collectionbuddy.test',
  password: 'e2e-password-not-a-secret',

  /** A second collector: another user's rows have to exist before "cannot see them" means anything. */
  other: {
    email: 'e2e-other@collectionbuddy.test',
    password: 'other-password-not-a-secret',
    category: 'Fremde Sammlung',
    item: 'Fremdes Fundstück',
  },

  // One scratch collection per writing spec: specs run in parallel against one database.
  categories: [
    'Münzen',
    'Briefmarken',
    'Werkstatt',
    'Fotostudio',
    'Freisteller',
    'Unschärfe',
    'Kamerafach',
    'Exportarchiv',
    'Leihgabe',
    'Vitrine',
    'Schatulle',
    'Umzugskiste',
    'Schaukasten',
    'Sortierkasten',
    'Etikett',
    'Bildergalerie',
    'Rückgängig',
    'Pannenwerkstatt',
    'Fotoalbum',
    'Bibliothek',
    'Depot',
    'Dunkelkammer',
    'Tauschkiste',
    'Neuzugänge',
    'Titelbilder',
    'Wiedererkennung',
    'Fundbüro',
    'Nachlese',
  ],
  /** For entries.spec.ts. */
  scratchCategory: 'Werkstatt',
  /** For photos.spec.ts, which also creates and deletes entries. */
  photoCategory: 'Fotostudio',
  /** For background-removal.spec.ts, which replaces stored photos. */
  cutoutCategory: 'Freisteller',
  /** For blurry-photo.spec.ts, which uploads blurry and sharp photos. */
  blurCategory: 'Unschärfe',
  /** For photo-camera.spec.ts, which photographs entries through the camera input. */
  cameraCategory: 'Kamerafach',
  /** For export.spec.ts, which also creates, photographs and deletes an entry. */
  exportCategory: 'Exportarchiv',
  /** For rls/editor-share.spec.ts, whose grantee edits and deletes the owner's entries here. */
  editorCategory: 'Leihgabe',
  /** For sharing.spec.ts, which issues and revokes a grant through the panel. */
  shareCategory: 'Vitrine',
  /** For shared-with-me.spec.ts, which leaves the grant it is given. */
  grantedCategory: 'Schatulle',
  /** For import.spec.ts, which exports this one and imports the copy back. */
  importCategory: 'Umzugskiste',
  /** For pagination.spec.ts -- the collection PAGING_ITEMS fills. */
  pagingCategory: 'Schaukasten',
  /** For pagination.spec.ts's delete-then-create journey, which empties its second page. */
  sortingCategory: 'Sortierkasten',
  /** For entry-details.spec.ts, which files entries with places and tags. */
  detailCategory: 'Etikett',
  /** For photo-viewer.spec.ts and photo-rotation.spec.ts, which photograph an entry and open it. */
  viewerCategory: 'Bildergalerie',
  /** For undo.spec.ts, which deletes an entry and takes it back. */
  undoCategory: 'Rückgängig',
  /** For failures.spec.ts, whose uploads are made to fail. */
  failureCategory: 'Pannenwerkstatt',
  /** For sign-out.spec.ts, as a collector of its own per parallel slot: a global sign-out revokes every session of its user. */
  /** For passkeys.spec.ts, a collector per parallel slot: its sign-outs are global. */
  passkeys: {
    password: 'passkeys-password-not-a-secret',
    category: 'Fingerabdruck',
    item: 'Fingerabdruckstück',
  },
  signOut: {
    password: 'sign-out-password-not-a-secret',
    category: 'Garderobe',
    item: 'Garderobenstück',
  },
  /** For first-run.spec.ts, as a collector of its own per parallel slot who owns nothing. */
  firstRun: {
    password: 'first-run-password-not-a-secret',
  },
  /** For account-deletion.spec.ts and rls/account-deletion.spec.ts, as collectors of their own per parallel slot: each deletes its account. */
  accountDeletion: {
    password: 'account-deletion-password-not-a-secret',
    category: 'Nachlass',
    item: 'Nachlassstück',
  },
  /** For import-quota.spec.ts, as a collector of its own per parallel slot: it fills that collector's photo quota. */
  photoQuota: {
    password: 'photo-quota-password-not-a-secret',
    category: 'Fotokontingent',
    item: 'Kontingentstück',
  },
  /** For rls/quotas.spec.ts's creation ceiling, as an owner and an editor of their own per parallel slot: it fills both to the brim. */
  entryQuota: {
    password: 'entry-quota-password-not-a-secret',
  },
  // The RLS specs below run in parallel files and category_shares is unique per (category, grantee).
  /** For rls/viewer-share-photographs.spec.ts, which grants and revokes around a photograph. */
  viewerPhotoCategory: 'Fotoalbum',
  /** For rls/search-rpc.spec.ts, which searches this one through every kind of grant. */
  searchCategory: 'Bibliothek',
  /** For rls/editor-share-limits.spec.ts, whose grantee is refused everything but entries. */
  editorLimitsCategory: 'Depot',
  /** For rls/editor-share-photographs.spec.ts, whose grantee photographs the owner's entries. */
  editorPhotoCategory: 'Dunkelkammer',
  /** For shared-with-me-editor.spec.ts, whose grantee writes here through the interface until demoted. */
  editorJourneyCategory: 'Tauschkiste',
  /** For rls/create-rpc.spec.ts, into which each kind of grantee tries to create an entry. */
  createCategory: 'Neuzugänge',
  /** For rls/cover.spec.ts, whose grantees try to choose the covers of the owner's entries. */
  coverCategory: 'Titelbilder',
  /** For rls/fingerprints.spec.ts, whose grantees read, write and search the owner's photograph fingerprints. */
  fingerprintCategory: 'Wiedererkennung',
  /** For lookup.spec.ts, as a collector of its own per parallel slot: indexing reads every photo its account owns. */
  lookup: {
    password: 'lookup-password-not-a-secret',
    category: 'Flohmarkt',
    item: 'Marktstand',
  },
  /** For suggestions.spec.ts, whose collector adds entries from their photo. */
  suggestionCategory: 'Fundbüro',
  /** For stored-suggestions.spec.ts, whose entries get suggestions from photos they have. */
  storedSuggestionCategory: 'Nachlese',

  // Oldest first; the list sorts newest first, so the last one here is the first card on the page.
  items: [
    // The Münzen entries: search.spec.ts's title, description, place and tag cases each match through that column alone.
    {
      category: 'Münzen',
      title: 'Silberdenar',
      description: 'Römische Republik, geprägt in Rom.',
      place: 'Rome',
      place_lat: 41.9028,
      place_lng: 12.4964,
      tags: ['antik', 'silber'],
    },
    {
      category: 'Münzen',
      title: 'Goldgulden',
      description: 'Florentiner Prägung mit Lilie.',
      place: 'Florence',
      place_lat: 43.7696,
      place_lng: 11.2558,
      tags: ['gold'],
    },
    {
      category: 'Münzen',
      // No place: the map should leave this one out while the list keeps it.
      title: 'Notgeld',
      description: 'Papiernotgeld aus der Inflationszeit.',
      ...UNPLACED,
      tags: ['papier'],
    },
    {
      category: 'Briefmarken',
      title: 'Blaue Mauritius',
      description: 'Zweipenny-Marke mit Randbeschädigung.',
      place: 'Port Louis',
      place_lat: -20.1609,
      place_lng: 57.5012,
      tags: ['selten'],
    },
    {
      // Keeps the scratch collection non-empty so writing tests have a baseline.
      category: 'Werkstatt',
      title: 'Werkstattstück',
      description: 'Bleibt liegen, damit die Werkstatt nie leer bleibt.',
      ...UNPLACED,
      tags: [],
    },
    {
      category: 'Fotostudio',
      title: 'Studiostück',
      description: 'Bleibt liegen, damit das Studio nie leer bleibt.',
      ...UNPLACED,
      tags: [],
    },
    {
      category: 'Fundbüro',
      title: 'Fundbürostück',
      description: 'Bleibt liegen, damit eines seiner Tags schon bekannt ist.',
      ...UNPLACED,
      tags: ['Silber'],
    },
    {
      category: 'Exportarchiv',
      title: 'Archivstück',
      description: 'Bleibt liegen, damit das Archiv nie leer bleibt.',
      ...UNPLACED,
      tags: [],
    },
    {
      category: 'Leihgabe',
      title: 'Leihstück',
      description: 'Bleibt liegen, damit die Leihgabe nie leer bleibt.',
      ...UNPLACED,
      tags: [],
    },
    {
      category: 'Vitrine',
      title: 'Vitrinenstück',
      description: 'Bleibt liegen, damit die Vitrine nie leer bleibt.',
      ...UNPLACED,
      tags: [],
    },
    {
      // What the grantee must be able to see through the grant.
      category: 'Schatulle',
      title: 'Schatullenstück',
      description: 'Bleibt liegen, damit die Schatulle nie leer bleibt.',
      ...UNPLACED,
      tags: [],
    },
    {
      // Exported and imported back, so the copy has something to carry.
      category: 'Umzugskiste',
      title: 'Umzugsstück',
      description: 'Reist einmal durch das Archiv und wieder zurück.',
      place: 'Bremen',
      place_lat: 53.0793,
      place_lng: 8.8017,
      tags: ['umzug'],
    },
    {
      // What rls/search-rpc.spec.ts searches for, so the title must stay unique across the seed.
      category: 'Bibliothek',
      title: 'Erstausgabe',
      description: 'Gebunden in Leinen, mit Widmung des Verfassers.',
      ...UNPLACED,
      tags: ['buch'],
    },
    ...BASELINE_ITEMS,
    ...PAGING_ITEMS,
    ...SORTING_ITEMS,
  ],
} as const;

/** The seeded items that belong to a category, newest first as the list shows them. */
export function itemsIn(category: string) {
  return SEED.items.filter((item) => item.category === category).toReversed();
}

export function titlesIn(category: string) {
  return itemsIn(category).map((item) => item.title);
}
