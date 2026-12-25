'use client';

import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { PlaceAutocomplete } from './PlaceAutocomplete';
import { Submit } from './Submit';
import { TagsInput } from './TagsInput';
import { withTypedTag } from './tagMatches';
import { useCategoryTags } from './useCategoryTags';
import type { ItemFormProps } from './types';
import { PhotoSuggestions } from '../Suggestions/PhotoSuggestions';
import type { FormFields } from '../Suggestions/suggestionChips';
import type { Coordinates } from '../../lib/coordinates';
import { fieldClasses } from '../ui/fieldClasses';
import { MAX_DESCRIPTION_LENGTH, MAX_TITLE_LENGTH } from '../../lib/textLimits';
import { buttonClasses } from '../ui/buttonClasses';

export type { ItemFormValues } from './types';

// `block` on all four labels or none: an inline label's line box pushes its field out of alignment.
const LABEL = 'block text-xs font-medium text-muted-foreground';

export default function ItemForm({
  categoryId,
  initial,
  photoSource,
  submitting = false,
  submitLabel,
  onSubmit,
  onCancel,
  onDirtyChange,
}: ItemFormProps) {
  const { t } = useI18n();
  const categoryTags = useCategoryTags(categoryId);

  // Callers reset by changing `key`; resyncing on `initial` identity would clear typing on any re-render.
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [place, setPlace] = useState(initial.place);
  // Carried through untouched unless the field is edited, so editing a title keeps the place's coordinates.
  const [placeCoords, setPlaceCoords] = useState<Coordinates | null>(
    initial.place_lat != null && initial.place_lng != null
      ? { lat: initial.place_lat, lng: initial.place_lng }
      : null,
  );
  // Positions of places a suggestion replaced, so going back to one keeps it pinned where it was.
  const [replacedPins, setReplacedPins] = useState(
    () => new Map<string, Coordinates>(),
  );
  const [tags, setTags] = useState<string[]>(initial.tags);
  const [typedTag, setTypedTag] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);

  // A tag typed but not confirmed is meant to be saved like the text of any other field.
  const allTags = withTypedTag(tags, typedTag);

  // `initial` does not change for the life of one mount, so it already is the "nothing typed" baseline.
  const isDirty =
    title !== initial.title ||
    description !== initial.description ||
    place !== initial.place ||
    (placeCoords?.lat ?? null) !== initial.place_lat ||
    (placeCoords?.lng ?? null) !== initial.place_lng ||
    allTags.length !== initial.tags.length ||
    allTags.some((tag, index) => tag !== initial.tags[index]);

  // Layout, not passive: the parent's guard must know before the next key, or an Escape right after typing closes unasked.
  useLayoutEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const titleId = useId();
  const descriptionId = useId();
  const placeId = useId();
  const tagsId = useId();
  const titleRef = useRef<HTMLInputElement>(null);

  const titleError = titleTouched && !title.trim();

  const handleSubmit = useCallback(
    (event: React.SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!title.trim()) {
        setTitleTouched(true);
        titleRef.current?.focus();
        return;
      }
      onSubmit({
        title,
        description,
        place,
        place_lat: placeCoords?.lat ?? null,
        place_lng: placeCoords?.lng ?? null,
        tags: withTypedTag(tags, typedTag),
      });
    },
    [onSubmit, title, description, place, placeCoords, tags, typedTag],
  );

  const handlePlaceChange = useCallback(
    (value: string, coords: Coordinates | null) => {
      setPlace(value);
      setPlaceCoords(coords);
    },
    [],
  );

  const fill = (fields: Partial<FormFields>) => {
    if (fields.title !== undefined) setTitle(fields.title);
    if (fields.description !== undefined) setDescription(fields.description);
    // "Use all" names the place already there too, whose position is not to be lost.
    if (fields.place !== undefined && fields.place !== place) {
      if (placeCoords) {
        setReplacedPins(new Map(replacedPins).set(place, placeCoords));
      }
      // Without coordinates for a new one, so the save looks them up as for a typed place.
      handlePlaceChange(fields.place, replacedPins.get(fields.place) ?? null);
    }
    if (fields.tags !== undefined) setTags(fields.tags);
  };

  return (
    <form className="space-y-3" onSubmit={handleSubmit} noValidate>
      <PhotoSuggestions
        categoryId={categoryId}
        source={photoSource}
        knownTags={categoryTags}
        form={{ title, description, place, tags }}
        onFill={fill}
        disabled={submitting}
      />
      {/* Desktop placement is done by the grid, not DOM order, so the phone column reads in source order. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-2 gap-y-3">
        <div className="space-y-1">
          <label htmlFor={titleId} className={LABEL}>
            {t('item_create.title')}
            <span aria-hidden="true"> *</span>
          </label>
          <input
            id={titleId}
            // Named for the end-to-end suite: every label is translated, so a label-based name pins a language.
            data-testid="item-title"
            ref={titleRef}
            value={title}
            maxLength={MAX_TITLE_LENGTH}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={() => setTitleTouched(true)}
            required
            aria-required="true"
            aria-invalid={titleError}
            aria-describedby={titleError ? `${titleId}-error` : undefined}
            className={fieldClasses()}
          />
          {titleError && (
            <p id={`${titleId}-error`} className="text-xs text-destructive">
              {t('item_create.title_required')}
            </p>
          )}
        </div>

        <div className="space-y-1 sm:col-start-2 sm:row-start-1 sm:row-span-3 sm:flex sm:flex-col">
          <label htmlFor={descriptionId} className={LABEL}>
            {t('item_create.description')}
          </label>
          {/* `flex-auto`, not `flex-1`, keeps a dragged height as the base size so the row grows with it. */}
          <textarea
            id={descriptionId}
            data-testid="item-description"
            value={description}
            maxLength={MAX_DESCRIPTION_LENGTH}
            onChange={(event) => setDescription(event.target.value)}
            rows={2}
            className={fieldClasses(
              // On a phone it grows with its text, up to a third of the screen, as it cannot be dragged there.
              'block max-sm:field-sizing-content max-sm:min-h-16 max-sm:max-h-48 sm:min-h-32 sm:flex-auto resize-none sm:resize-y',
            )}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor={placeId} className={LABEL}>
            {t('item_create.place')}
          </label>
          <PlaceAutocomplete
            id={placeId}
            value={place}
            onChange={handlePlaceChange}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor={tagsId} className={LABEL}>
            {t('item_create.tags')}
          </label>
          <TagsInput
            id={tagsId}
            tags={tags}
            setTags={setTags}
            onTypedTagChange={setTypedTag}
            knownTags={categoryTags}
          />
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-1">
        {onCancel && (
          <button
            type="button"
            data-testid="item-cancel"
            onClick={onCancel}
            className={buttonClasses()}
          >
            {t('common.cancel')}
          </button>
        )}

        <Submit submitting={submitting} label={submitLabel} />
      </div>
    </form>
  );
}
