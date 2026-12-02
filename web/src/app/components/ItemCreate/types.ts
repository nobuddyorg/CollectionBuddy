export type Props = {
  categoryId: string;
  /** The new entry's id, for a photo to follow it. */
  onCreated: (id: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** A lookup's photo, uploaded to the entry once it exists; an empty list for none. */
  photos?: File[];
};
