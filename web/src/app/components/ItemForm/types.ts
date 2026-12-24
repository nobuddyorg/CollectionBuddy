import type { ItemFields } from '../../data/items';
import type { Coordinates } from '../../lib/coordinates';
import type { NewEntryPhoto } from '../Suggestions/types';

/** `coords` is null when the gazetteer's answer had no usable geometry; the label is still kept. */
export type PlaceChoice = { label: string; coords: Coordinates | null };

// Widened to plain `string`: the database stores blank as NULL, but a controlled input needs a value.
export type ItemFormValues = Omit<
  ItemFields,
  'id' | 'description' | 'place'
> & {
  description: string;
  place: string;
};

export const EMPTY_ITEM_FORM_VALUES: ItemFormValues = {
  title: '',
  description: '',
  place: '',
  place_lat: null,
  place_lng: null,
  tags: [],
};

export type ItemFormProps = {
  /** The collection the entry is in, whose tags are offered while typing. */
  categoryId: string;
  initial: ItemFormValues;
  /** Only for a new entry: its photo, from which suggestions can be made. */
  newEntry?: NewEntryPhoto;
  submitting?: boolean;
  submitLabel: string;
  onSubmit: (values: ItemFormValues) => void;
  onCancel?: () => void;
  /** Reported whenever any field stops (or resumes) matching `initial`, so a caller can confirm a discard. */
  onDirtyChange?: (dirty: boolean) => void;
};
