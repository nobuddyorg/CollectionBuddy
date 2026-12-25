// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  readSuggestionOptIn,
  readSuggestionPermission,
} from '../../data/suggestionOptIn';
import { askForSuggestion } from '../../data/suggestions';
import { listCategoryTags } from '../../data/tags';
import { I18nProvider } from '../../i18n/I18nProvider';
import { claimUserData } from '../../userData';
import { loadSwitch } from '../Suggestions/suggestionSwitch';
import ItemForm from './index';
import { EMPTY_ITEM_FORM_VALUES } from './types';
import type { ItemFormProps, ItemFormValues } from './types';

vi.mock('../../data/tags', () => ({ listCategoryTags: vi.fn() }));
vi.mock('../../data/suggestionOptIn');
vi.mock('../../data/suggestions', () => ({ askForSuggestion: vi.fn() }));
vi.mock('../../data/suggestionsLeft', () => ({
  SUGGESTIONS_PER_DAY: { account: 150, everyone: 600 },
  readSuggestionsLeft: vi.fn().mockResolvedValue({
    data: { account: 87, everyone: 412 },
    error: null,
  }),
}));

beforeEach(() => {
  vi.mocked(listCategoryTags).mockResolvedValue({ data: [], error: null });
});

const NO_PHOTOS: ItemFormProps['photoSource'] = {
  kind: 'stored',
  categoryName: 'Coins',
  entryId: 'entry-1',
  photos: [],
};
const ONE_PHOTO: ItemFormProps['photoSource'] = {
  kind: 'new',
  categoryName: 'Coins',
  photos: [new File(['jpeg'], 'coin.jpg')],
  onPhotosChange: vi.fn(),
};

function renderForm(
  initial: ItemFormValues = EMPTY_ITEM_FORM_VALUES,
  onDirtyChange = vi.fn(),
) {
  render(
    <I18nProvider>
      <ItemForm
        categoryId="cat-1"
        initial={initial}
        photoSource={NO_PHOTOS}
        submitLabel="Save"
        onSubmit={vi.fn()}
        onDirtyChange={onDirtyChange}
      />
    </I18nProvider>,
  );
  return { onDirtyChange };
}

describe('ItemForm submission', () => {
  function renderWithSubmit(initial: ItemFormValues = EMPTY_ITEM_FORM_VALUES) {
    const onSubmit = vi.fn();
    render(
      <I18nProvider>
        <ItemForm
          categoryId="cat-1"
          initial={initial}
          photoSource={NO_PHOTOS}
          submitLabel="Save"
          onSubmit={onSubmit}
          onDirtyChange={vi.fn()}
        />
      </I18nProvider>,
    );
    return { onSubmit };
  }

  it('refuses to submit an entry with no title, and says which field is wrong', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderWithSubmit();

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Title is required.')).toBeVisible();
    const title = screen.getByLabelText(/title/i);
    expect(title).toHaveFocus();
    expect(title).toHaveAttribute('aria-invalid', 'true');
  });

  it('saves a tag that was typed but never confirmed, and counts it as a change', async () => {
    const user = userEvent.setup();
    vi.mocked(listCategoryTags).mockResolvedValue({
      data: ['Silver'],
      error: null,
    });
    const onSubmit = vi.fn();
    const onDirtyChange = vi.fn();
    render(
      <I18nProvider>
        <ItemForm
          categoryId="cat-1"
          initial={{ ...EMPTY_ITEM_FORM_VALUES, title: 'Dime', tags: ['usa'] }}
          photoSource={NO_PHOTOS}
          submitLabel="Save"
          onSubmit={onSubmit}
          onDirtyChange={onDirtyChange}
        />
      </I18nProvider>,
    );
    onDirtyChange.mockClear();

    await user.type(screen.getByTestId('item-tags'), 'silver');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ tags: ['usa', 'Silver'] }),
    );
  });

  // An entry edited without touching its place must keep the coordinates it already had.
  it('carries the coordinates of an untouched place through a save', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderWithSubmit({
      ...EMPTY_ITEM_FORM_VALUES,
      title: 'Seated Dime',
      place: 'Bonn',
      place_lat: 50.7,
      place_lng: 7.1,
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ place_lat: 50.7, place_lng: 7.1 }),
    );
  });

  it('drops stale coordinates once the place is hand-edited', async () => {
    // A long-enough query starts PlaceAutocomplete's debounced search; stubbed so it never hits the network.
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({ ok: true, json: async () => ({ features: [] }) }),
    );
    try {
      const user = userEvent.setup();
      const { onSubmit } = renderWithSubmit({
        ...EMPTY_ITEM_FORM_VALUES,
        title: 'Seated Dime',
        place: 'Bonn',
        place_lat: 50.7,
        place_lng: 7.1,
      });

      await user.type(screen.getByTestId('item-place'), 'x');
      await user.click(screen.getByRole('button', { name: 'Save' }));

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          place: 'Bonnx',
          place_lat: null,
          place_lng: null,
        }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('submits no coordinates for an entry that never had any', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderWithSubmit({
      ...EMPTY_ITEM_FORM_VALUES,
      title: 'Seated Dime',
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ place_lat: null, place_lng: null }),
    );
  });
});

// WCAG 2.5.3: someone who says the label they see has to reach the field.
describe('ItemForm labels', () => {
  it('names the place and tag fields by the labels shown above them', () => {
    renderForm();
    expect(screen.getByTestId('item-place')).toHaveAccessibleName('Place');
    expect(screen.getByTestId('item-tags')).toHaveAccessibleName('Tags');
  });
});

// The database's ceilings (0016_bound_row_volume.sql), stopped at the keyboard instead of as a failed save.
describe('ItemForm text limits', () => {
  it('stops each text field at the length the database accepts', () => {
    renderForm();
    expect(screen.getByTestId('item-title')).toHaveAttribute(
      'maxlength',
      '300',
    );
    expect(screen.getByTestId('item-description')).toHaveAttribute(
      'maxlength',
      '10000',
    );
    expect(screen.getByTestId('item-place')).toHaveAttribute(
      'maxlength',
      '500',
    );
  });
});

describe('ItemForm tag suggestions', () => {
  it('offers the collection’s tags while typing', async () => {
    vi.mocked(listCategoryTags).mockResolvedValue({
      data: ['silver'],
      error: null,
    });
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByTestId('item-tags'), 'sil');

    expect(await screen.findByRole('option')).toHaveTextContent('silver');
    expect(listCategoryTags).toHaveBeenCalledWith('cat-1');
  });

  it('still takes a typed tag when the collection’s tags could not be read', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      vi.mocked(listCategoryTags).mockResolvedValue({
        data: null,
        error: new Error('offline'),
      });
      const user = userEvent.setup();
      renderForm();

      await user.type(screen.getByTestId('item-tags'), 'silver{Enter}');

      expect(screen.getByTestId('tag-chip')).toHaveTextContent('silver');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(log).toHaveBeenCalledOnce();
    } finally {
      log.mockRestore();
    }
  });
});

describe('ItemForm suggestions from a photo', () => {
  beforeEach(async () => {
    claimUserData('uid-1');
    vi.mocked(readSuggestionOptIn).mockResolvedValue({
      data: true,
      error: null,
    });
    vi.mocked(readSuggestionPermission).mockResolvedValue({
      data: 'allowed',
      error: null,
    });
    await loadSwitch();
  });

  it('offers none for an entry without a photo', () => {
    renderForm();

    expect(screen.queryByTestId('suggestions')).not.toBeInTheDocument();
  });

  it('fills the fields only when used, the place without coordinates of its own', async () => {
    vi.mocked(listCategoryTags).mockResolvedValue({
      data: ['silver'],
      error: null,
    });
    vi.mocked(askForSuggestion).mockResolvedValue({
      kind: 'answered',
      suggestion: {
        title: 'Wilhelm II',
        other_titles: [],
        place: 'Berlin',
        tags: ['Silver'],
        text: '5 MARK',
      },
    });
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <ItemForm
          categoryId="cat-1"
          initial={{
            ...EMPTY_ITEM_FORM_VALUES,
            title: 'Coin',
            place: 'Bonn',
            place_lat: 50.7,
            place_lng: 7.1,
          }}
          photoSource={ONE_PHOTO}
          submitLabel="Save"
          onSubmit={onSubmit}
        />
      </I18nProvider>,
    );

    await user.click(screen.getByTestId('suggestions-suggest'));
    await screen.findByTestId('suggestion-tag');
    expect(screen.getByTestId('item-title')).toHaveValue('Coin');
    // One alone leaves the rest of the form as it is.
    await user.click(screen.getByTestId('suggestion-tag'));
    expect(screen.getByTestId('tag-chip')).toHaveTextContent('silver');
    expect(screen.getByTestId('item-place')).toHaveValue('Bonn');
    await user.click(screen.getByTestId('suggestion-title'));
    expect(screen.getByTestId('tag-chip')).toHaveTextContent('silver');
    await user.click(screen.getByTestId('suggestion-text'));
    await user.click(screen.getByTestId('suggestion-place'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      title: 'Wilhelm II',
      place: 'Berlin',
      place_lat: null,
      place_lng: null,
      tags: ['silver'],
      description: '5 MARK',
    });
  });

  it('goes back to a replaced place with the coordinates it had, and so to an unchanged form', async () => {
    vi.mocked(askForSuggestion).mockResolvedValue({
      kind: 'answered',
      suggestion: {
        title: null,
        other_titles: [],
        place: 'Berlin',
        tags: [],
        text: null,
      },
    });
    const onDirtyChange = vi.fn();
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <ItemForm
          categoryId="cat-1"
          initial={{
            ...EMPTY_ITEM_FORM_VALUES,
            title: 'Coin',
            place: 'Bonn',
            place_lat: 50.7,
            place_lng: 7.1,
          }}
          photoSource={ONE_PHOTO}
          submitLabel="Save"
          onSubmit={vi.fn()}
          onDirtyChange={onDirtyChange}
        />
      </I18nProvider>,
    );
    await user.click(screen.getByTestId('suggestions-suggest'));
    await user.click(await screen.findByTestId('suggestion-place'));
    expect(screen.getByTestId('item-place')).toHaveValue('Berlin');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    await user.click(screen.getByTestId('suggestion-place-before'));

    expect(screen.getByTestId('item-place')).toHaveValue('Bonn');
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('keeps the position of a place it does not replace when everything new is taken at once', async () => {
    vi.mocked(askForSuggestion).mockResolvedValue({
      kind: 'answered',
      suggestion: {
        title: null,
        other_titles: [],
        place: null,
        tags: ['silver', 'empire'],
        text: null,
      },
    });
    const initial = {
      ...EMPTY_ITEM_FORM_VALUES,
      title: 'Coin',
      place: 'Bonn',
      place_lat: 50.7,
      place_lng: 7.1,
    };
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <ItemForm
          categoryId="cat-1"
          initial={initial}
          photoSource={ONE_PHOTO}
          submitLabel="Save"
          onSubmit={onSubmit}
        />
      </I18nProvider>,
    );

    await user.click(screen.getByTestId('suggestions-suggest'));
    await user.click(await screen.findByTestId('suggestions-use-all'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      ...initial,
      tags: ['silver', 'empire'],
    });
  });
});

describe('ItemForm dirty tracking', () => {
  it('reports not dirty on mount, for a blank form', () => {
    const { onDirtyChange } = renderForm();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('reports dirty once a field diverges from initial', async () => {
    const user = userEvent.setup();
    const { onDirtyChange } = renderForm();
    onDirtyChange.mockClear();

    await user.type(screen.getByTestId('item-title'), 'Roman coin');

    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  it('reports not dirty once the field is edited back to its initial value', async () => {
    const user = userEvent.setup();
    const { onDirtyChange } = renderForm();

    const title = screen.getByTestId('item-title');
    await user.type(title, 'x');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    await user.clear(title);
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('reports not dirty on mount when editing an item, before anything changes', () => {
    const { onDirtyChange } = renderForm({
      title: 'Roman coin',
      description: 'Found at a flea market',
      place: '',
      place_lat: null,
      place_lng: null,
      tags: ['coins'],
    });
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('reports dirty when an edited item’s field is changed from its loaded value', async () => {
    const user = userEvent.setup();
    const { onDirtyChange } = renderForm({
      title: 'Roman coin',
      description: '',
      place: '',
      place_lat: null,
      place_lng: null,
      tags: [],
    });
    onDirtyChange.mockClear();

    await user.type(screen.getByTestId('item-description'), 'A note');

    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });
});
