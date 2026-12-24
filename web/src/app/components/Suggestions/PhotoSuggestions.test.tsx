// @vitest-environment jsdom
import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
import { stubCoarsePointer } from '../../lib/useCameraCapture.test-support';
import { claimUserData } from '../../userData';
import { LOOKUP_STORAGE_KEY } from '../Lookup/useLookupPreference';
import { PhotoSuggestions } from './PhotoSuggestions';
import { suggestFromSimilar } from './suggestFromSimilar';
import type { FormFields } from './suggestionChips';
import { suggestionStorageKey } from './useSuggestionPreference';

vi.mock('../../data/suggestions', () => ({ askForSuggestion: vi.fn() }));
vi.mock('../../data/suggestionsLeft', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/suggestionsLeft')>()),
  readSuggestionsLeft: vi.fn(),
}));
vi.mock('./suggestFromSimilar', () => ({ suggestFromSimilar: vi.fn() }));

const photo = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });

const suggestion = (parts: Partial<Suggestion>): Suggestion => ({
  title: null,
  other_titles: [],
  place: null,
  tags: [],
  text: null,
  ...parts,
});
const WILHELM = suggestion({
  title: 'Wilhelm II 1913',
  place: 'Berlin',
  tags: ['silver', 'Empire'],
  text: '5 MARK',
});

const EMPTY: FormFields = { title: '', place: '', tags: [], description: '' };

/** Stands in for the form: it holds the fields and the photo, as ItemForm and its dialog do. */
function Form({
  initialPhotos,
  initialFields,
  disabled,
}: {
  initialPhotos: File[];
  initialFields: FormFields;
  disabled: boolean;
}) {
  const [photos, setPhotos] = useState(initialPhotos);
  const [fields, setFields] = useState(initialFields);
  return (
    <>
      <PhotoSuggestions
        categoryId="coins"
        newEntry={{
          categoryName: 'Coins',
          photos,
          onPhotosChange: setPhotos,
        }}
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

function renderForm({
  photos = [photo],
  fields = EMPTY,
  disabled = false,
}: { photos?: File[]; fields?: FormFields; disabled?: boolean } = {}) {
  return render(
    <I18nProvider>
      <Form initialPhotos={photos} initialFields={fields} disabled={disabled} />
    </I18nProvider>,
  );
}

const turnOnSuggestions = () =>
  localStorage.setItem(suggestionStorageKey('uid-1'), 'on');
const turnOnLookup = () => localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');

const reads = (outcome: SuggestionOutcome) =>
  vi.mocked(askForSuggestion).mockResolvedValue(outcome);
const readsSuggestion = (parts: Suggestion) =>
  reads({ kind: 'answered', suggestion: parts });

const leaves = (left: SuggestionsLeft) =>
  vi.mocked(readSuggestionsLeft).mockResolvedValue({ data: left, error: null });
const suggestButton = () => screen.getByRole('button', { name: 'Suggest' });

const fields = () =>
  JSON.parse(screen.getByTestId('fields').textContent) as FormFields;
const status = () => screen.getByTestId('suggestions-status');
const chipTexts = () =>
  screen
    .queryAllByTestId(/^suggestion-(title|place|tag|text)$/)
    .map((chip) => chip.textContent);
const press = (name: string | RegExp) =>
  userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('lang', 'en');
  claimUserData('uid-1');
  vi.mocked(askForSuggestion).mockReset();
  vi.mocked(suggestFromSimilar).mockReset();
  vi.mocked(readSuggestionsLeft).mockReset();
  leaves({ account: 87, everyone: 412 });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PhotoSuggestions', () => {
  it('offers nothing while suggestions and the lookup are both off', () => {
    renderForm();

    expect(screen.queryByTestId('suggestions')).toBeNull();
  });

  it('takes a photo for the entry, then offers Suggest, and sends nothing by itself', async () => {
    turnOnSuggestions();
    renderForm({ photos: [] });
    expect(screen.queryByTestId('suggestions-suggest')).toBeNull();
    expect(screen.queryByTestId('suggestions-take-photo')).toBeNull();

    await userEvent.upload(
      screen.getByTestId('suggestions-choose-photo'),
      photo,
    );

    expect(screen.getByTestId('photos')).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: 'Suggest' })).toBeVisible();
    // Its control gone, the focus stays in the panel.
    expect(screen.getByTestId('suggestions')).toHaveFocus();
    expect(status()).toBeEmptyDOMElement();
    expect(askForSuggestion).not.toHaveBeenCalled();
  });

  it('offers the camera as well on a touch screen', async () => {
    stubCoarsePointer(true);
    turnOnSuggestions();
    renderForm({ photos: [] });

    const camera = screen.getByTestId('suggestions-take-photo');
    expect(camera).toHaveAttribute('capture', 'environment');
    await userEvent.upload(camera, photo);

    expect(screen.getByTestId('photos')).toHaveTextContent('1');
  });

  it('drops the photo again', async () => {
    turnOnSuggestions();
    renderForm();

    await press('Remove photo');

    expect(screen.getByTestId('photos')).toHaveTextContent('0');
    expect(screen.getByTestId('suggestions-choose-photo')).toBeEnabled();
  });

  it('keeps the photo as it is while the entry is saved', () => {
    turnOnSuggestions();
    renderForm({ disabled: true });

    expect(screen.getByRole('button', { name: 'Remove photo' })).toBeDisabled();
  });

  it('says before Suggest is pressed what is sent and to whom', () => {
    turnOnSuggestions();
    turnOnLookup();
    renderForm();

    expect(
      screen.getByText(/sends the photo, .* and its tags to Cloudflare/),
    ).toBeVisible();
  });

  it('only compares on the device while suggestions are off, and says so', async () => {
    turnOnLookup();
    vi.mocked(suggestFromSimilar).mockResolvedValue(
      suggestion({ tags: ['Silver'] }),
    );
    renderForm();
    expect(screen.getByText(/the photo is not sent/)).toBeVisible();

    await press('Suggest');

    expect(await screen.findByTestId('suggestion-tag')).toHaveTextContent(
      'Silver',
    );
    expect(askForSuggestion).not.toHaveBeenCalled();
  });

  it('announces that it works, ignores a second press, and offers what came', async () => {
    turnOnSuggestions();
    const answer = Promise.withResolvers<SuggestionOutcome>();
    vi.mocked(askForSuggestion).mockReturnValue(answer.promise);
    renderForm();

    await press('Suggest');
    expect(status()).toHaveTextContent('Looking at the photo…');
    expect(status()).toHaveRole('status');
    const suggest = screen.getByRole('button', { name: 'Suggest' });
    expect(suggest).toHaveAttribute('aria-disabled', 'true');
    expect(suggest).toHaveFocus();
    await press('Suggest');
    expect(askForSuggestion).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        photo,
        collection: 'Coins',
        tags: ['Silver'],
        language: 'en',
      }),
      expect.any(AbortSignal),
    );

    await act(async () =>
      answer.resolve({ kind: 'answered', suggestion: WILHELM }),
    );
    expect(status()).toHaveTextContent('5 suggestions');
    expect(suggest).toHaveAttribute('aria-disabled', 'false');
    expect(chipTexts()).toEqual([
      'TitleWilhelm II 1913',
      'PlaceBerlin',
      'TagSilver',
      'TagEmpirenew',
      'TextAdd to the description5 MARK',
    ]);
    expect(fields()).toEqual(EMPTY);
  });

  it('fills the form chip by chip, keeping the focus in the panel', async () => {
    turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm({
      fields: {
        title: 'Coin',
        place: 'Bonn',
        tags: ['gift'],
        description: 'From my aunt.',
      },
    });
    await press('Suggest');

    await userEvent.click(await screen.findByTestId('suggestion-title'));
    expect(fields().title).toBe('Wilhelm II 1913');
    expect(screen.getByTestId('suggestions')).toContainElement(
      document.activeElement as HTMLElement,
    );
    await userEvent.click(screen.getByTestId('suggestion-place'));
    await press(/Silver/);
    await userEvent.click(screen.getByTestId('suggestion-text'));

    expect(fields()).toEqual({
      title: 'Wilhelm II 1913',
      place: 'Berlin',
      tags: ['gift', 'Silver'],
      description: 'From my aunt.\n\n5 MARK',
    });
    expect(status()).toHaveTextContent('1 suggestion – pick it');
    // One left is its own "Use all".
    expect(screen.queryByTestId('suggestions-use-all')).toBeNull();
  });

  it('uses them all at once', async () => {
    turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm();
    await press('Suggest');

    await userEvent.click(await screen.findByTestId('suggestions-use-all'));

    expect(fields()).toEqual({
      title: 'Wilhelm II 1913',
      place: 'Berlin',
      tags: ['Silver', 'Empire'],
      description: '5 MARK',
    });
    expect(chipTexts()).toEqual([]);
    expect(status()).toHaveTextContent('Every suggestion is used.');
  });

  it('offers several names as one choice, best first, and the others to swap to', async () => {
    turnOnSuggestions();
    readsSuggestion({
      ...WILHELM,
      other_titles: ['Imperial eagle', 'Coin 5 Mark'],
    });
    renderForm();
    await press('Suggest');

    const names = () => screen.getByTestId('suggestion-names');
    expect(names()).toHaveAccessibleName('Title – choose one');
    expect(chipTexts().slice(0, 4)).toEqual([
      'Wilhelm II 1913',
      'Imperial eagle',
      '5 Mark',
      'PlaceBerlin',
    ]);
    expect(status()).toHaveTextContent('5 suggestions');

    await press('Imperial eagle');
    expect(fields().title).toBe('Imperial eagle');
    expect(names()).toHaveAccessibleName('A different title instead');
    expect(status()).toHaveTextContent('4 suggestions');

    await userEvent.click(screen.getByTestId('suggestions-use-all'));
    expect(fields().title).toBe('Imperial eagle');
    expect(status()).toHaveTextContent('Every suggestion is used.');
    expect(chipTexts()).toEqual(['Wilhelm II 1913', '5 Mark']);

    await press('5 Mark');
    expect(fields().title).toBe('5 Mark');
    expect(chipTexts()).toEqual(['Wilhelm II 1913', 'Imperial eagle']);
    expect(screen.getByTestId('suggestions')).toContainElement(
      document.activeElement as HTMLElement,
    );
  });

  it('takes the best of several names with all the rest', async () => {
    turnOnSuggestions();
    readsSuggestion({ ...WILHELM, other_titles: ['Imperial eagle'] });
    renderForm();
    await press('Suggest');

    await userEvent.click(await screen.findByTestId('suggestions-use-all'));

    expect(fields().title).toBe('Wilhelm II 1913');
    expect(chipTexts()).toEqual(['Imperial eagle']);
    expect(status()).toHaveTextContent('Every suggestion is used.');
  });

  it('does not offer again what was taken and then corrected, until asked again', async () => {
    turnOnSuggestions();
    readsSuggestion(WILHELM);
    renderForm();
    await press('Suggest');
    await userEvent.click(await screen.findByTestId('suggestions-use-all'));

    await press('Correct by hand');

    expect(fields()).toEqual({
      title: 'Wilhelm II 1914',
      place: 'Potsdam',
      tags: [],
      description: '3 MARK',
    });
    expect(chipTexts()).toEqual([]);
    expect(status()).toHaveTextContent('Every suggestion is used.');

    await press('Suggest');
    expect(await screen.findAllByTestId('suggestion-tag')).toHaveLength(2);
    expect(chipTexts()).toHaveLength(5);
  });

  it('says when nothing was recognised', async () => {
    turnOnSuggestions();
    readsSuggestion(suggestion({ tags: ['coin'] }));
    renderForm();

    await press('Suggest');

    expect(status()).toHaveTextContent('Nothing was recognised');
  });

  it.each([
    ['unavailable', /not available right now/],
    ['no_answer', /There was no answer/],
    ['unreadable_photo', /could not be read/],
  ] as const)('says why there is no suggestion: %s', async (failure, text) => {
    turnOnSuggestions();
    reads({ kind: 'failed', failure });
    renderForm();

    await press('Suggest');

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(status()).toBeEmptyDOMElement();
  });

  it('shows what similar entries share although the model was not available, similar ones first', async () => {
    turnOnSuggestions();
    turnOnLookup();
    vi.mocked(suggestFromSimilar).mockResolvedValue(
      suggestion({ place: 'Hamburg' }),
    );
    reads({ kind: 'failed', failure: 'unavailable' });
    renderForm();

    await press('Suggest');

    expect(await screen.findByRole('alert')).toHaveTextContent('not available');
    expect(chipTexts()).toEqual(['PlaceHamburg']);
  });

  it('shows what the model read although comparing failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    turnOnSuggestions();
    turnOnLookup();
    vi.mocked(suggestFromSimilar).mockRejectedValue(new Error('no model'));
    readsSuggestion(WILHELM);
    renderForm();

    await press('Suggest');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Comparing with your entries did not work.',
    );
    expect(chipTexts()).toHaveLength(5);
  });

  it('abandons the request when the photo is removed', async () => {
    turnOnSuggestions();
    vi.mocked(askForSuggestion).mockReturnValue(new Promise(() => {}));
    renderForm();
    await press('Suggest');
    const [, signal] = vi.mocked(askForSuggestion).mock.calls[0];

    await press('Remove photo');

    expect(signal.aborted).toBe(true);
  });

  it('abandons the request when the form closes', async () => {
    turnOnSuggestions();
    vi.mocked(askForSuggestion).mockReturnValue(new Promise(() => {}));
    const { unmount } = renderForm();
    await press('Suggest');
    const [, signal] = vi.mocked(askForSuggestion).mock.calls[0];

    unmount();

    expect(signal.aborted).toBe(true);
  });

  describe('today’s quota', () => {
    it('is shown before a photo is chosen, and not asked for while suggestions are off', async () => {
      turnOnLookup();
      const { unmount } = renderForm({ photos: [] });
      expect(screen.queryByTestId('suggestions-quota')).toBeNull();
      expect(readSuggestionsLeft).not.toHaveBeenCalled();
      unmount();

      turnOnSuggestions();
      renderForm({ photos: [] });

      expect(
        await screen.findByText('Suggestions for 87 of 100 photos left today.'),
      ).toBeVisible();
    });

    it('counts again when another photo is chosen, after each answer, and describes Suggest', async () => {
      turnOnSuggestions();
      readsSuggestion(WILHELM);
      renderForm({ photos: [] });
      leaves({ account: 86, everyone: 412 });
      await userEvent.upload(
        screen.getByTestId('suggestions-choose-photo'),
        photo,
      );
      expect(await screen.findByText(/86 of 100/)).toBeVisible();

      leaves({ account: 85, everyone: 412 });
      await press('Suggest');

      expect(await screen.findByText(/85 of 100/)).toBeVisible();
      expect(suggestButton()).toHaveAccessibleDescription(
        'Suggestions for 85 of 100 photos left today.',
      );
    });

    it('is not asked for a new photo while only the lookup is on', async () => {
      turnOnLookup();
      renderForm({ photos: [] });

      await userEvent.upload(
        screen.getByTestId('suggestions-choose-photo'),
        photo,
      );

      expect(suggestButton()).toHaveAccessibleDescription('');
      expect(readSuggestionsLeft).not.toHaveBeenCalled();
    });

    it('stops Suggest before any press once it is used up, says so, and keeps the button’s focus', async () => {
      turnOnSuggestions();
      leaves({ account: 0, everyone: 412 });
      renderForm();

      expect(await screen.findByTestId('suggestions-spent')).toHaveTextContent(
        /used up.*suggestions for 100 photos.*no photo is analysed.*fill in the entry yourself/,
      );
      await press('Suggest');

      expect(suggestButton()).toHaveAttribute('aria-disabled', 'true');
      expect(suggestButton()).toHaveFocus();
      expect(suggestButton()).toHaveAccessibleDescription(/no photo is/);
      expect(askForSuggestion).not.toHaveBeenCalled();
      expect(screen.queryByText(/^Suggest sends/)).toBeNull();
      expect(status()).toBeEmptyDOMElement();
    });

    it('promises no suggestion for a photo while nothing is left', async () => {
      turnOnSuggestions();
      leaves({ account: 0, everyone: 412 });
      renderForm({ photos: [] });

      expect(
        await screen.findByText('Add a photo to the entry right away.'),
      ).toBeVisible();
      expect(screen.getByTestId('suggestions-spent')).toBeVisible();
      expect(screen.queryByText(/get suggestions for it/)).toBeNull();
    });

    it('leaves the lookup working once it is used up, and says nothing is sent', async () => {
      turnOnSuggestions();
      turnOnLookup();
      leaves({ account: 87, everyone: 0 });
      vi.mocked(suggestFromSimilar).mockResolvedValue(
        suggestion({ tags: ['Silver'] }),
      );
      renderForm();
      expect(await screen.findByTestId('suggestions-spent')).toHaveTextContent(
        'at most 600',
      );
      expect(screen.getByTestId('suggestions-spent')).toHaveTextContent(
        /no photo is .* sent to Cloudflare.*Suggest still compares/,
      );
      expect(screen.queryByText(/the photo is not sent/)).toBeNull();

      await press('Suggest');

      expect(await screen.findByTestId('suggestion-tag')).toBeVisible();
      expect(askForSuggestion).not.toHaveBeenCalled();
    });

    it('says it once when the function refuses first', async () => {
      turnOnSuggestions();
      reads({ kind: 'spent', owner: 'everyone' });
      renderForm();

      await press('Suggest');

      expect(await screen.findByTestId('suggestions-spent')).toHaveTextContent(
        'suggestions for all accounts',
      );
      expect(screen.queryByRole('alert')).toBeNull();
      await press('Suggest');
      expect(askForSuggestion).toHaveBeenCalledOnce();
    });

    it('leaves suggesting to the server when it cannot be read', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(readSuggestionsLeft).mockResolvedValue({
        data: null,
        error: new Error('offline'),
      });
      turnOnSuggestions();
      readsSuggestion(WILHELM);
      renderForm();

      await press('Suggest');

      expect(await screen.findByTestId('suggestion-title')).toBeVisible();
      expect(screen.getByTestId('suggestions-quota')).toHaveTextContent(/^$/);
    });
  });
});
