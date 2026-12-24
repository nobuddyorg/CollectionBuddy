import type { FormFields } from './suggestionChips';

/** A new entry's collection by name, the photo it will get, and the way to change that. */
export type NewEntryPhoto = {
  categoryName: string;
  /** At most one; an empty list for none. */
  photos: File[];
  onPhotosChange: (photos: File[]) => void;
};

export type PhotoSuggestionsProps = {
  categoryId: string;
  newEntry: NewEntryPhoto;
  /** The collection's tags, most used first. */
  knownTags: string[];
  form: FormFields;
  onFill: (fields: Partial<FormFields>) => void;
  /** While the entry is saved: the photo it is saved with stays the one shown. */
  disabled: boolean;
};
