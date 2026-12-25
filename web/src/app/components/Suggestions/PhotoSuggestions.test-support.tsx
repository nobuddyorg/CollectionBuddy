import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import {
  readSuggestionOptIn,
  readSuggestionPermission,
} from '../../data/suggestionOptIn';
import {
  askForSuggestion,
  type Suggestion,
  type SuggestionOutcome,
} from '../../data/suggestions';
import {
  readSuggestionsLeft,
  type SuggestionsLeft,
} from '../../data/suggestionsLeft';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { ReadResult } from '../../lib/pages';
import { claimUserData } from '../../userData';
import { LOOKUP_STORAGE_KEY } from '../Lookup/useLookupPreference';
import { PhotoSuggestions } from './PhotoSuggestions';
import { suggestFromSimilar } from './suggestFromSimilar';
import type { FormFields } from './suggestionChips';
import { loadSwitch } from './suggestionSwitch';
import type { PhotoSource, StoredPhoto } from './types';

// Each test file mocks data/suggestionOptIn, data/suggestions, data/suggestionsLeft and suggestFromSimilar itself.
export const photo = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });

export const suggestion = (parts: Partial<Suggestion>): Suggestion => ({
  title: null,
  other_titles: [],
  place: null,
  tags: [],
  text: null,
  ...parts,
});
export const WILHELM = suggestion({
  title: 'Wilhelm II 1913',
  place: 'Berlin',
  tags: ['silver', 'Empire'],
  text: '5 MARK',
});

export const EMPTY: FormFields = {
  title: '',
  place: '',
  tags: [],
  description: '',
};

/** Stands in for the form: it holds the fields and the photo, as ItemForm and its dialog do. */
function Form({
  initialPhotos,
  stored,
  initialFields,
  disabled,
}: {
  initialPhotos: File[];
  /** The photos of the entry being edited; none for a new one. */
  stored?: StoredPhoto[];
  initialFields: FormFields;
  disabled: boolean;
}) {
  const [photos, setPhotos] = useState(initialPhotos);
  const [fields, setFields] = useState(initialFields);
  const source: PhotoSource = stored
    ? {
        kind: 'stored',
        categoryName: 'Coins',
        entryId: 'entry-1',
        photos: stored,
      }
    : {
        kind: 'new',
        categoryName: 'Coins',
        photos,
        onPhotosChange: setPhotos,
      };
  return (
    <>
      <PhotoSuggestions
        categoryId="coins"
        source={source}
        knownTags={['Silver']}
        form={fields}
        onFill={(filled) => setFields((current) => ({ ...current, ...filled }))}
        disabled={disabled}
      />
      <button
        onClick={() =>
          setFields({
            title: 'Wilhelm II 1914',
            place: 'Potsdam',
            tags: [],
            description: '3 MARK',
          })
        }
      >
        Correct by hand
      </button>
      <output data-testid="fields">{JSON.stringify(fields)}</output>
      <output data-testid="photos">{photos.length}</output>
    </>
  );
}

type FormSetup = {
  photos?: File[];
  stored?: StoredPhoto[];
  fields?: FormFields;
  disabled?: boolean;
};

/** The rendered tree, for a test that re-renders it with other stored photos. */
export const formTree = ({
  photos = [photo],
  stored,
  fields = EMPTY,
  disabled = false,
}: FormSetup = {}) => (
  <I18nProvider>
    <Form
      initialPhotos={photos}
      stored={stored}
      initialFields={fields}
      disabled={disabled}
    />
  </I18nProvider>
);

export const renderForm = (setup: FormSetup = {}) => render(formTree(setup));

/** Known before the form opens, as after the menu showed it. */
export const turnOnSuggestions = async () => {
  answers(readSuggestionOptIn, true);
  await loadSwitch();
};
export const turnOnLookup = () =>
  localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');

export const answers = <Question, T>(
  read: (question: Question) => Promise<ReadResult<T>>,
  data: T,
) => vi.mocked(read).mockResolvedValue({ data, error: null });
export const reads = (outcome: SuggestionOutcome) =>
  vi.mocked(askForSuggestion).mockResolvedValue(outcome);
export const readsSuggestion = (parts: Suggestion) =>
  reads({ kind: 'answered', suggestion: parts });

export const leaves = (left: SuggestionsLeft) =>
  vi.mocked(readSuggestionsLeft).mockResolvedValue({ data: left, error: null });
/** Whatever it is called, which depends on whether the model is asked. */
export const suggestButton = () => screen.getByTestId('suggestions-suggest');
export const ask = () => userEvent.click(suggestButton());

export const fields = () =>
  JSON.parse(screen.getByTestId('fields').textContent) as FormFields;
export const status = () => screen.getByTestId('suggestions-status');
export const chipTexts = () =>
  screen
    .queryAllByTestId(/^suggestion-(title|place|tag|text)$/)
    .map((chip) => chip.textContent);
export const press = (name: string | RegExp) =>
  userEvent.click(screen.getByRole('button', { name }));

/** Everything off and allowed, and most of the day left. */
export function startAfresh() {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('lang', 'en');
  claimUserData('uid-1');
  vi.mocked(askForSuggestion).mockReset();
  vi.mocked(suggestFromSimilar).mockReset();
  vi.mocked(readSuggestionsLeft).mockReset();
  leaves({ account: 87, everyone: 412 });
  answers(readSuggestionOptIn, false);
  answers(readSuggestionPermission, 'allowed');
}
