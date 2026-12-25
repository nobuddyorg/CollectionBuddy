import type { FormFields } from './suggestionChips';

/** A photo an entry already has; it shows once a URL is signed. */
export type StoredPhoto = {
  id: string;
  pathFull: string;
  urlFull?: string;
  urlThumb?: string;
};

/** Where the photo to suggest from comes from, and the name of the entry's collection. */
export type PhotoSource = { categoryName: string } & (
  | {
      /** The photo a new entry will get, and the way to change that. */
      kind: 'new';
      /** At most one; an empty list for none. */
      photos: File[];
      onPhotosChange: (photos: File[]) => void;
    }
  | {
      /** The photos of an entry being edited, which are read and never changed. */
      kind: 'stored';
      entryId: string;
      /** The cover first; an empty list for none. */
      photos: StoredPhoto[];
    }
);

export type NewPhotoSource = Extract<PhotoSource, { kind: 'new' }>;
export type StoredPhotoSource = Extract<PhotoSource, { kind: 'stored' }>;

export type PhotoSuggestionsProps = {
  categoryId: string;
  source: PhotoSource;
  /** The collection's tags, most used first. */
  knownTags: string[];
  form: FormFields;
  onFill: (fields: Partial<FormFields>) => void;
  /** While the entry is saved: the photo it is saved with stays the one shown. */
  disabled: boolean;
};
