// @vitest-environment jsdom
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { PlaceAutocomplete } from './PlaceAutocomplete';
import { feature, photonAnswer } from './usePhoton.test-support';
import type { PhotonFeature } from '../../data/photon';

const germanCity = (osmId: number, city: string): PhotonFeature => ({
  ...feature(osmId, { city, country: 'Germany' }),
  geometry: { type: 'Point', coordinates: [6.96, 50.94] },
});

// Inside aria-modal="true", content outside the dialog's subtree is invisible to assistive tech.
function renderInDialog(value = 'Col') {
  const onChange = vi.fn();
  const view = render(
    <I18nProvider>
      <div role="dialog" aria-modal="true" data-testid="dialog">
        <PlaceAutocomplete value={value} onChange={onChange} />
        <input data-testid="next-field" />
      </div>
    </I18nProvider>,
  );
  return {
    onChange,
    dialog: screen.getByTestId('dialog'),
    unmount: view.unmount,
  };
}

const scrollIntoView = vi.fn();

function installDefaultPlaceSearch() {
  scrollIntoView.mockReset();
  // jsdom lays nothing out, so it has no scrollIntoView to call.
  Element.prototype.scrollIntoView = scrollIntoView;
  window.localStorage.setItem('lang', 'en');
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        photonAnswer([germanCity(1, 'Cologne'), germanCity(2, 'Colmar')]),
      ),
  );
}

describe('PlaceAutocomplete options', () => {
  beforeEach(installDefaultPlaceSearch);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders the listbox inside the dialog subtree rather than portaled to body', async () => {
    const { dialog } = renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');

    const listbox = await screen.findByRole('listbox');
    expect(dialog.contains(listbox)).toBe(true);
    expect(listbox.parentElement).not.toBe(document.body);
  });

  it('keeps aria-controls and aria-activedescendant pointing at IDs that resolve inside the dialog', async () => {
    const { dialog } = renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');
    await screen.findByRole('listbox');

    const controlsId = input.getAttribute('aria-controls');
    expect(controlsId).toBeTruthy();
    expect(dialog.querySelector(`#${controlsId}`)).not.toBeNull();

    await userEvent.keyboard('{ArrowDown}');

    await waitFor(() => {
      const activeId = input.getAttribute('aria-activedescendant');
      expect(activeId).toBeTruthy();
      expect(dialog.querySelector(`#${activeId}`)).not.toBeNull();
    });
  });

  it('highlights the active option via aria-selected as ArrowDown moves through the list', async () => {
    renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');
    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveAttribute('aria-selected', 'false');

    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => {
      expect(options[0]).toHaveAttribute('aria-selected', 'true');
    });
    expect(options[1]).toHaveAttribute('aria-selected', 'false');

    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => {
      expect(options[1]).toHaveAttribute('aria-selected', 'true');
    });
    expect(scrollIntoView.mock.contexts).toEqual([options[0], options[1]]);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });
  });

  it('picks the active option on Enter and reports its coordinates', async () => {
    const { onChange } = renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');
    await screen.findAllByRole('option');

    await userEvent.keyboard('{ArrowDown}{Enter}');

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(
        'Cologne, Germany',
        expect.objectContaining({ lat: 50.94, lng: 6.96 }),
      );
    });
  });

  // The row renders through formatDisplay, so a countrycode-only feature shows the country dedupe saw.
  it('falls back to the country code when a feature has no country name', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          photonAnswer([feature(3, { city: 'Strasbourg', countrycode: 'FR' })]),
        ),
    );

    renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');

    const option = await screen.findByRole('option');
    expect(option).toHaveTextContent('France');
  });

  it('picks a result on click and reports its coordinates', async () => {
    const { onChange } = renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');
    const options = await screen.findAllByRole('option');

    await userEvent.click(options[0]);

    expect(onChange).toHaveBeenCalledWith(
      'Cologne, Germany',
      expect.objectContaining({ lat: 50.94, lng: 6.96 }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  it('does not open the menu on focus when the query is still too short', async () => {
    renderInDialog('a');
    const input = screen.getByRole('combobox');

    await userEvent.click(input);

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('shows a loading state while the search is in flight', async () => {
    let resolveFetch: (value: unknown) => void = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );
    renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');

    expect(await screen.findByText('Searching…')).toBeVisible();

    resolveFetch(photonAnswer());
  });

  it('reports a search failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');

    expect(await screen.findByTestId('place-error')).toHaveTextContent(
      'Place search failed. Please try again.',
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Place search failed. Please try again.',
    );
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('says there are no results for a query that matches nothing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(photonAnswer()));
    renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');

    await waitFor(() => {
      expect(screen.getAllByText('No results')).toHaveLength(2);
    });
    expect(screen.getByRole('status')).toHaveTextContent('No results');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  // A region inserted already filled is not reliably read out, so it is there before the first search.
  it('announces how many suggestions arrived in a region that was there all along', async () => {
    renderInDialog();
    const input = screen.getByRole('combobox');
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();

    await userEvent.type(input, 'X');
    const listbox = await screen.findByRole('listbox', { name: 'Place' });

    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('2 results');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(within(listbox).getAllByRole('option')).toHaveLength(2);
    expect(listbox.children).toHaveLength(2);
  });
});

describe('PlaceAutocomplete menu', () => {
  beforeEach(installDefaultPlaceSearch);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('flips the menu above the field when there is not enough room below', async () => {
    const originalInnerHeight = window.innerHeight;
    const originalOffsetHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'offsetHeight',
    );
    Object.defineProperty(window, 'innerHeight', {
      value: 750,
      configurable: true,
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get: () => 300,
    });
    try {
      renderInDialog();
      const input = screen.getByRole('combobox');
      input.parentElement!.getBoundingClientRect = () =>
        ({ top: 680, bottom: 700 }) as DOMRect;

      await userEvent.type(input, 'X');
      const listbox = await screen.findByRole('listbox');

      expect(listbox.parentElement).toHaveClass('bottom-full');
    } finally {
      Object.defineProperty(window, 'innerHeight', {
        value: originalInnerHeight,
        configurable: true,
      });
      if (originalOffsetHeight) {
        Object.defineProperty(
          HTMLElement.prototype,
          'offsetHeight',
          originalOffsetHeight,
        );
      }
    }
  });

  it('closes the menu when something outside the field and its menu is clicked', async () => {
    renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');
    await screen.findByRole('listbox');

    await userEvent.click(document.body);

    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  it('leaves the menu open when the click lands on the menu itself', async () => {
    renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');
    const options = await screen.findAllByRole('option');

    // A mousedown on an option must not count as "outside" and close the menu under the coming click.
    await userEvent.pointer({ target: options[0], keys: '[MouseLeft>]' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await userEvent.pointer({ target: options[0], keys: '[/MouseLeft]' });
  });

  it('leaves the menu open when the click lands on the field itself', async () => {
    renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');
    await screen.findByRole('listbox');

    await userEvent.click(input);

    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('leaves the menu open for a click on the wrapper around the field, not just the field or menu', async () => {
    renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');
    await screen.findByRole('listbox');

    fireEvent.mouseDown(input.parentElement!);

    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('removes its outside-click listener when unmounted, not leaking it into later renders', async () => {
    const addSpy = vi.spyOn(document, 'addEventListener');
    const removeSpy = vi.spyOn(document, 'removeEventListener');

    const { unmount } = renderInDialog();
    const input = screen.getByRole('combobox');
    // The listener only attaches while focused.
    await userEvent.type(input, 'X');
    const mousedownAdds = addSpy.mock.calls.filter(
      ([type]) => type === 'mousedown',
    );
    expect(mousedownAdds.length).toBeGreaterThan(0);

    unmount();

    const mousedownRemoves = removeSpy.mock.calls.filter(
      ([type]) => type === 'mousedown',
    );
    expect(mousedownRemoves).toEqual(mousedownAdds);
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it('closes the menu on Tab, which goes on to the next field', async () => {
    renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');
    await screen.findByRole('listbox');

    await userEvent.tab();

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.getByTestId('next-field')).toHaveFocus();
  });

  it('closes a "No results" menu on Escape, and leaves the next Escape to the dialog', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(photonAnswer()));
    const onDocumentKeyDown = vi.fn();
    document.addEventListener('keydown', onDocumentKeyDown);
    try {
      renderInDialog();
      await userEvent.type(screen.getByRole('combobox'), 'X');
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent('No results');
      });
      onDocumentKeyDown.mockClear();

      await userEvent.keyboard('{Escape}');
      expect(screen.queryByText('No results')).not.toBeInTheDocument();
      expect(onDocumentKeyDown).not.toHaveBeenCalled();

      await userEvent.keyboard('{Escape}');
      expect(onDocumentKeyDown).toHaveBeenCalledOnce();
    } finally {
      document.removeEventListener('keydown', onDocumentKeyDown);
    }
  });

  it('closes the menu on Escape without letting the keystroke escape the component', async () => {
    renderInDialog();
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'X');
    await screen.findByRole('listbox');

    await userEvent.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });
});
