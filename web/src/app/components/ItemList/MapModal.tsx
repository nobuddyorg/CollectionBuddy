'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';

import { useI18n } from '../../i18n/useI18n';
import { useToast } from '../Toast/ToastProvider';
import { SEARCH_MIN_LENGTH } from '../../data/itemSearch';
import CenteredModal from '../CenteredModal';
import EmptyState from '../EmptyState';
import Icon, { IconType } from '../Icon';
import LoadError from '../LoadError';
import { useKeptFocus } from '../Lookup/useKeptFocus';
import { Spinner } from '../ui/Spinner';
import { usePlaces } from '../Map/usePlaces';
import { useCurrentLocation } from '../Map/useCurrentLocation';
import { useMapFraming } from '../Map/useMapFraming';

// The map's only import() site, shared with the prefetch: Turbopack emits a separate chunk per site.
const loadMap = () => import('../Map');
const MapView = dynamic(loadMap, { ssr: false });

/** Warms the map's chunk and Leaflet's on intent; a failed prefetch is retried on the actual open. */
export function prefetchMap(): void {
  void Promise.all([loadMap(), import('leaflet')]).catch(() => {});
}

// Fixed light colours and a solid plate, as the tiles beneath never go dark.
const MAP_NOTE_CLASS =
  'max-w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-900 shadow-md wrap-anywhere';

// As tall as Leaflet's own zoom buttons across from them (globals.css).
const MAP_BUTTON_CLASS =
  'flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-900 shadow-sm hover:opacity-90 disabled:opacity-40 max-sm:h-11 max-sm:w-11 pointer-coarse:h-11 pointer-coarse:w-11';

const MESSAGE_CLASS = 'flex h-full items-center justify-center px-6';

export function MapModal({
  categoryId,
  search,
  canEdit,
  open,
  onOpenChange,
  onShowPlace,
}: {
  categoryId: string;
  search: string;
  canEdit: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Narrows the catalogue to the entries at one pin's exact place text. */
  onShowPlace: (place: string) => void;
}) {
  const { t, tCount, language } = useI18n();
  const toast = useToast();

  const {
    places,
    unplaced,
    loading: loadingPlaces,
    error: placesError,
    reload: reloadPlaces,
  } = usePlaces({
    categoryId,
    search,
    enabled: open,
    canEdit,
    language,
  });

  // Starts empty; the map frames pins as they stream in on its own.
  const {
    command: mapCommand,
    tap,
    frameAllAutomatically,
  } = useMapFraming(open);

  const mapMarkers = useMemo(
    () =>
      places.map((place) => ({
        lat: place.lat,
        lng: place.lng,
        popupText: place.name,
        titles: place.titles,
        // Only when count > 1: a lone entry is already named by the place line, and "1 entries" is avoided.
        countLabel:
          place.titles.length > 1
            ? t('item_list.map_entries_count', {
                count: place.titles.length,
              })
            : undefined,
        // The map closes on the way, so the list it narrows is what shows.
        action: {
          label: t('item_list.map_show_in_list'),
          onSelect: () => {
            onOpenChange(false);
            onShowPlace(place.name);
          },
        },
      })),
    [onOpenChange, onShowPlace, places, t],
  );

  // Waits for a pin, not just for loading: `loadingPlaces` is still false on the render that opens the map.
  useEffect(() => {
    if (!open || loadingPlaces || places.length === 0) return;
    frameAllAutomatically();
  }, [open, loadingPlaces, places.length, frameAllAutomatically]);

  const {
    location: currentLocation,
    locating,
    request: requestLocation,
  } = useCurrentLocation(open);

  // Asks for a fresh fix: in an installed PWA this tap is the gesture the permission prompt hangs off.
  const showCurrentLocation = useCallback(async () => {
    const frame = tap('fitCurrent');
    const result = await requestLocation();
    if (!result.ok) {
      toast.error(
        t(
          result.reason === 'denied'
            ? 'item_list.location_denied'
            : 'item_list.location_unavailable',
        ),
      );
      return;
    }
    frame();
  }, [requestLocation, toast, t, tap]);

  const body = useRef<HTMLDivElement>(null);
  // The retry disappears as it is pressed, and the focus it had with it.
  useKeptFocus(placesError ? 'failed' : 'loaded', body);

  const nothingToPin = !placesError && !loadingPlaces && places.length === 0;

  return (
    <CenteredModal
      open={open}
      onOpenChange={onOpenChange}
      title={t('item_list.map_title')}
      size="full"
    >
      <div ref={body} tabIndex={-1} className="h-full outline-none">
        {placesError && (
          <div role="alert" className={MESSAGE_CLASS}>
            <LoadError
              testId="map-load-error"
              title={t('item_list.map_error')}
              busy={false}
              onRetry={reloadPlaces}
            />
          </div>
        )}

        {/* Mounted while still empty: a status region inserted already filled is not reliably read out. */}
        <div role="status" className={nothingToPin ? MESSAGE_CLASS : ''}>
          {nothingToPin && unplaced > 0 && (
            <EmptyState
              data-testid="map-unplaced"
              symbol="📍"
              title={tCount('item_list.map_unplaced', { count: unplaced })}
            />
          )}
          {nothingToPin && unplaced === 0 && (
            // A generic empty message would read as "no places" when a search is what emptied the map.
            <EmptyState
              data-testid="map-empty"
              symbol="📍"
              title={t(
                search.length >= SEARCH_MIN_LENGTH
                  ? 'item_list.map_empty_filtered'
                  : 'item_list.map_empty',
              )}
            />
          )}
        </div>

        {!placesError && (loadingPlaces || places.length > 0) && (
          // Mounted before the places resolve, so Leaflet's chunk and first tiles load meanwhile.
          <div className="relative h-full">
            {/* `relative` here: `z-[1000]` then only has to clear Leaflet's own control layer. */}
            <MapView
              command={mapCommand}
              markers={mapMarkers}
              currentLocation={
                currentLocation
                  ? {
                      lat: currentLocation.lat,
                      lng: currentLocation.lng,
                      popupText: t('item_list.you_are_here'),
                    }
                  : undefined
              }
              labels={{
                zoomIn: t('item_list.map_zoom_in'),
                zoomOut: t('item_list.map_zoom_out'),
                closePopup: t('common.close'),
                attribution: t('item_list.map_attribution'),
              }}
            />
            {loadingPlaces && (
              // Fixed light colours and a solid plate: at 80% theme opacity this vanished on pale tiles.
              <div
                role="status"
                aria-label={t('common.loading')}
                className="absolute top-2 left-1/2 z-[1000] flex -translate-x-1/2 max-sm:top-16 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-900 shadow-md"
              >
                <Spinner size="sm" />
                {t('common.loading')}
              </div>
            )}
            {/* Above the attribution, which has to stay readable. */}
            <div className="absolute bottom-7 left-2 z-[1000] flex max-w-[calc(100%-1rem)] flex-col items-start gap-1">
              {search.length >= SEARCH_MIN_LENGTH && (
                // The map has no search of its own: name the catalogue's, which narrows the pins (#912).
                <p data-testid="map-search-note" className={MAP_NOTE_CLASS}>
                  {t('item_list.map_search_note', { term: search })}
                </p>
              )}
              {!loadingPlaces && unplaced > 0 && (
                <p data-testid="map-unplaced" className={MAP_NOTE_CLASS}>
                  {tCount('item_list.map_unplaced', { count: unplaced })}
                </p>
              )}
            </div>
            {/* Fixed light colours, not theme tokens: the map tiles beneath never go dark. */}
            <div className="absolute top-2 right-2 z-[1000] bg-white/80 backdrop-blur rounded-lg flex gap-1 p-1">
              <button
                type="button"
                data-testid="zoom-to-location"
                onClick={() => void showCurrentLocation()}
                className={MAP_BUTTON_CLASS}
                aria-label={t('item_list.zoom_to_current_location')}
                title={t('item_list.zoom_to_current_location')}
                aria-busy={locating}
                disabled={locating}
              >
                <Icon icon={IconType.Gps} className="w-5 h-5" />
              </button>
              <button
                type="button"
                data-testid="frame-all-pins"
                onClick={() => tap('fitAll')()}
                className={MAP_BUTTON_CLASS}
                aria-label={t('item_list.frame_all_pins')}
                title={t('item_list.frame_all_pins')}
              >
                <Icon icon={IconType.Frame} className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </CenteredModal>
  );
}
