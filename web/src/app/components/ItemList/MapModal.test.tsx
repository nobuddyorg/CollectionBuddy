// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { ToastProvider } from '../Toast/ToastProvider';
import { usePlaces } from '../Map/usePlaces';
import {
  useCurrentLocation,
  type LocationResult,
} from '../Map/useCurrentLocation';
import { MapModal, prefetchMap } from './MapModal';
import type { MapCommand, MapProps } from '../Map/types';

vi.mock('../Map/usePlaces', () => ({ usePlaces: vi.fn() }));
vi.mock('../Map/useCurrentLocation', () => ({ useCurrentLocation: vi.fn() }));

// Leaflet needs a real layout engine; this stand-in records the markers, the last command and the labels.
type DrawnFrame = {
  markers: unknown[];
  command: MapCommand | null;
  labels: MapProps['labels'];
};
const drawn: DrawnFrame[] = [];
vi.mock('../Map', () => ({
  default: ({ markers, command, labels }: DrawnFrame) => {
    drawn.push({ markers, command, labels });
    return <div data-testid="map" />;
  },
}));

// Counts evaluations, so a test can tell whether anything asked for Leaflet's chunk.
const leafletLoaded = vi.hoisted(() => vi.fn());
vi.mock('leaflet', () => {
  leafletLoaded();
  return { default: {} };
});

function place(name: string, titles: string[]) {
  return { name, lat: 50, lng: 7, titles };
}

function placesState(overrides: Partial<ReturnType<typeof usePlaces>> = {}) {
  vi.mocked(usePlaces).mockReturnValue({
    places: [],
    unplaced: 0,
    loading: false,
    error: false,
    reload: vi.fn(),
    ...overrides,
  });
}

function locationState(
  overrides: Partial<ReturnType<typeof useCurrentLocation>> = {},
) {
  vi.mocked(useCurrentLocation).mockReturnValue({
    location: null,
    locating: false,
    request: vi
      .fn()
      .mockResolvedValue({ ok: true, coords: { lat: 1, lng: 2 } }),
    ...overrides,
  });
}

type ModalProps = Partial<Parameters<typeof MapModal>[0]>;

function Modal(props: ModalProps) {
  return (
    <I18nProvider>
      <ToastProvider>
        <MapModal
          categoryId="cat-1"
          search=""
          canEdit
          open
          onOpenChange={vi.fn()}
          onShowPlace={vi.fn()}
          {...props}
        />
      </ToastProvider>
    </I18nProvider>
  );
}

const renderModal = (props: ModalProps = {}) => render(<Modal {...props} />);

describe('MapModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    drawn.length = 0;
    window.localStorage.setItem('lang', 'en');
    placesState();
    locationState();
  });

  // A viewer's map must not write coordinates RLS would refuse anyway.
  it("hands the category's write access to the places it loads", () => {
    renderModal({ canEdit: false });

    expect(usePlaces).toHaveBeenCalledWith(
      expect.objectContaining({ categoryId: 'cat-1', canEdit: false }),
    );
  });

  it('reports that the map itself is broken rather than showing an empty one', () => {
    placesState({ error: true });
    renderModal();

    expect(screen.getByRole('alert')).toHaveTextContent(
      /Couldn't load map locations/i,
    );
    expect(screen.queryByTestId('map')).not.toBeInTheDocument();
  });

  it('offers to load the places again, and keeps the focus in the dialog once it did', async () => {
    const reload = vi.fn();
    placesState({ error: true, reload });
    const { rerender } = render(<Modal />);

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledOnce();

    placesState({ loading: true });
    rerender(<Modal />);
    expect(screen.getByRole('dialog')).toContainElement(
      document.activeElement as HTMLElement,
    );
    expect(document.body).not.toHaveFocus();
  });

  // "No places yet" would read as "never placed anything" when a search is what emptied the map.
  it('says the search emptied the map, not the collection', () => {
    renderModal({ search: 'zzz' });

    expect(screen.getByText('No locations match your search')).toBeVisible();
  });

  it('says the collection has no places when nothing is being searched for', () => {
    renderModal({ search: '' });

    expect(screen.getByText('No locations to show yet')).toBeVisible();
  });

  it('draws a pin per place, counting the entries only where there is more than one', async () => {
    placesState({
      places: [place('Bonn', ['a', 'b']), place('Köln', ['c'])],
    });
    renderModal();

    // Matched by count, not wording: which language the memo was built in depends on render order.
    await waitFor(() => expect(drawn.length).toBeGreaterThan(0));
    const markers = drawn.at(-1)?.markers as {
      popupText: string;
      countLabel?: string;
    }[];
    expect(markers.map((marker) => marker.popupText)).toEqual(['Bonn', 'Köln']);
    expect(markers[0]?.countLabel).toMatch(/^2 /);
    expect(markers[1]?.countLabel).toBeUndefined();
  });

  it("gives each pin's popup Show in list: it closes the map and narrows the list to that exact place", async () => {
    placesState({ places: [place('Bonn', ['a']), place('Köln', ['c'])] });
    const onOpenChange = vi.fn();
    const onShowPlace = vi.fn();
    renderModal({ onOpenChange, onShowPlace });

    await waitFor(() => expect(drawn.length).toBeGreaterThan(0));
    const markers = drawn.at(-1)?.markers as {
      action: { label: string; onSelect: () => void };
    }[];
    // Either language: which one the memo was built in depends on render order.
    expect(markers[1].action.label).toMatch(
      /^(Show in list|In der Liste zeigen)$/,
    );

    markers[1].action.onSelect();

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onShowPlace).toHaveBeenCalledExactlyOnceWith('Köln');
  });

  // Leaflet draws its zoom buttons, a popup's close button and attribution itself, in English unless handed the words.
  it("hands the map its zoom, popup and attribution labels in the app's language", async () => {
    placesState({ places: [place('Bonn', ['a'])] });
    renderModal();

    await waitFor(() =>
      expect(drawn.at(-1)?.labels).toEqual({
        zoomIn: 'Zoom in',
        zoomOut: 'Zoom out',
        closePopup: 'Close',
        attribution: 'OpenStreetMap contributors',
      }),
    );
  });

  it("names the catalogue's search that narrows the pins, as the map has none of its own", async () => {
    placesState({ places: [place('Bonn', ['a'])] });
    renderModal({ search: 'Silberdenar' });

    expect(await screen.findByTestId('map-search-note')).toHaveTextContent(
      'Pins for entries matching your search “Silberdenar”',
    );
  });

  it('names no search when the term is too short for the list to use', async () => {
    placesState({ places: [place('Bonn', ['a'])] });
    renderModal({ search: 'si' });

    expect(await screen.findByTestId('map')).toBeVisible();
    expect(screen.queryByTestId('map-search-note')).not.toBeInTheDocument();
  });

  it('says how many places it could not pin, beside the ones it could', async () => {
    placesState({ places: [place('Bonn', ['a'])], unplaced: 2 });
    renderModal();

    expect(await screen.findByTestId('map-unplaced')).toHaveTextContent(
      '2 places have no location and are not shown',
    );
  });

  it('names a single place it could not pin in the singular', async () => {
    placesState({ places: [place('Bonn', ['a'])], unplaced: 1 });
    renderModal();

    expect(await screen.findByTestId('map-unplaced')).toHaveTextContent(
      '1 place has no location and is not shown',
    );
  });

  // "No locations yet" would hide that the collection has places, just none the map can pin.
  it('says the places could not be pinned when none of them could', () => {
    placesState({ unplaced: 3 });
    renderModal();

    expect(screen.getByTestId('map-unplaced')).toHaveTextContent(
      '3 places have no location and are not shown',
    );
    expect(screen.queryByTestId('map-empty')).not.toBeInTheDocument();
    expect(screen.queryByTestId('map')).not.toBeInTheDocument();
  });

  it.each([
    ['nothing to show', 0, 'No locations to show yet'],
    ['only places it cannot pin', 1, '1 place has no location'],
  ])(
    'says %s in a status region that was there before the answer, so it is read out',
    async (_answer, unplaced, text) => {
      placesState({ loading: true });
      const { rerender } = render(<Modal />);
      await screen.findByTestId('map');
      const region = screen
        .getAllByRole('status')
        .find((status) => status.textContent === '')!;

      placesState({ unplaced });
      rerender(<Modal />);

      expect(region).toBeVisible();
      expect(region).toHaveTextContent(text);
    },
  );

  it('counts nothing as unpinned while the places are still loading', async () => {
    placesState({ places: [place('Bonn', ['a'])], unplaced: 2, loading: true });
    renderModal();

    expect(await screen.findByTestId('map')).toBeVisible();
    expect(screen.queryByTestId('map-unplaced')).not.toBeInTheDocument();
  });

  it('shows the map while places are still resolving, with a progress chip', async () => {
    placesState({ places: [place('Bonn', ['a'])], loading: true });
    renderModal();

    expect(await screen.findByTestId('map')).toBeVisible();
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeVisible();
  });

  it('frames every pin once the places have settled', async () => {
    placesState({ places: [place('Bonn', ['a'])] });
    renderModal();

    await waitFor(() =>
      expect(drawn.at(-1)?.command).toMatchObject({ kind: 'fitAll' }),
    );
  });

  it('frames every pin again on request, as a new command', async () => {
    placesState({ places: [place('Bonn', ['a'])] });
    renderModal();
    await waitFor(() => expect(drawn.at(-1)?.command).not.toBeNull());
    const first = drawn.at(-1)?.command?.id;

    await userEvent.click(
      screen.getByRole('button', { name: 'Show all locations' }),
    );

    expect(drawn.at(-1)?.command?.id).toBe((first ?? 0) + 1);
  });

  it('frames the current location once the fix arrives', async () => {
    placesState({ places: [place('Bonn', ['a'])] });
    const request = vi
      .fn()
      .mockResolvedValue({ ok: true, coords: { lat: 1, lng: 2 } });
    locationState({ request, location: { lat: 1, lng: 2 } });
    renderModal();

    await userEvent.click(
      screen.getByRole('button', { name: 'Zoom to current location' }),
    );

    expect(request).toHaveBeenCalled();
    await waitFor(() =>
      expect(drawn.at(-1)?.command).toMatchObject({ kind: 'fitCurrent' }),
    );
  });

  // The fix resolving after a later "show all" tap must not undo it.
  it('keeps the later tap when the location fix arrives after it', async () => {
    placesState({ places: [place('Bonn', ['a'])] });
    let resolveFix: (result: LocationResult) => void = () => {};
    const request = vi.fn(
      () => new Promise<LocationResult>((resolve) => (resolveFix = resolve)),
    );
    locationState({ request, location: { lat: 1, lng: 2 } });
    renderModal();
    await waitFor(() => expect(drawn.at(-1)?.command).not.toBeNull());

    await userEvent.click(
      screen.getByRole('button', { name: 'Zoom to current location' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Show all locations' }),
    );
    const afterShowAll = drawn.at(-1)?.command;
    await act(async () =>
      resolveFix({ ok: true, location: { lat: 1, lng: 2 } }),
    );

    expect(afterShowAll).toMatchObject({ kind: 'fitAll' });
    expect(drawn.at(-1)?.command).toEqual(afterShowAll);
  });

  it('explains a refused location rather than failing silently', async () => {
    placesState({ places: [place('Bonn', ['a'])] });
    locationState({
      request: vi.fn().mockResolvedValue({ ok: false, reason: 'denied' }),
    });
    renderModal();

    await userEvent.click(
      screen.getByRole('button', { name: 'Zoom to current location' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(/blocked/i);
  });

  it('explains a location that simply could not be found', async () => {
    placesState({ places: [place('Bonn', ['a'])] });
    locationState({
      request: vi.fn().mockResolvedValue({ ok: false, reason: 'unavailable' }),
    });
    renderModal();

    await userEvent.click(
      screen.getByRole('button', { name: 'Zoom to current location' }),
    );

    expect(await screen.findByRole('alert')).toBeVisible();
  });

  it('disables the location button while a fix is being taken', () => {
    placesState({ places: [place('Bonn', ['a'])] });
    locationState({ locating: true });
    renderModal();

    expect(
      screen.getByRole('button', { name: 'Zoom to current location' }),
    ).toBeDisabled();
  });

  // Leaflet is the map's heaviest chunk; left to the map's mount, it would load only after the click.
  it('warms Leaflet along with the map on intent', async () => {
    prefetchMap();
    await waitFor(() => expect(leafletLoaded).toHaveBeenCalledOnce());
  });
});
