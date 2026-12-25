export type Props = {
  categoryId: string;
  categoryName: string;
  /** The new entry's id, for a photo to follow it. */
  onCreated: (id: string) => void;
  /** Closes the form, which asks first where something would be lost. */
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** The photo uploaded to the entry once it exists, a lookup's or one picked here; an empty list for none. */
  photos: File[];
  onPhotosChange: (photos: File[]) => void;
};
