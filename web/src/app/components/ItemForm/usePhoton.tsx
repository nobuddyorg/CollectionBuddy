'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SEARCH_MIN_LENGTH } from '../../data/itemSearch';
import { useSyncedRef } from '../../lib/useSyncedRef';
import {
  coordsFromFeature,
  photonLang,
  searchPhotonFeatures,
  type PhotonFeature,
} from '../../data/photon';
import type { PlaceChoice } from './types';

// Not the shared useDebouncedValue: refocusing must restart the wait even when the query is unchanged.
const SEARCH_DEBOUNCE_MS = 300;
const PLACE_SUGGESTION_LIMIT = 5;

export function formatPlaceDisplay(
  properties: PhotonFeature['properties'],
  regionNames: Intl.DisplayNames,
): { city: string; country: string | undefined; line2: string; key: string } {
  const city =
    properties.city ||
    properties.town ||
    properties.village ||
    properties.municipality ||
    properties.name ||
    '';
  const country =
    properties.country ||
    (properties.countrycode
      ? regionNames.of(properties.countrycode.toUpperCase())
      : undefined);
  const line2 = [properties.state, country].filter(Boolean).join(', ');
  // Each side is normalized on its own, or whitespace trailing off `city` sits mid-key and breaks dedupe.
  const normalize = (text: string) =>
    text.toLowerCase().replace(/\s+/g, ' ').trim();
  const key = `${normalize(city)}|||${normalize(line2)}`;
  return { city, country, line2, key };
}

export function placeLabel(
  properties: PhotonFeature['properties'],
  regionNames: Intl.DisplayNames,
): string {
  const { city, country } = formatPlaceDisplay(properties, regionNames);
  const suffix = country || properties.state;
  return suffix ? `${city}, ${suffix}` : city;
}

// First by OSM id, then by rendered display: differently-tagged nodes for one city format identically.
export function dedupePhotonFeatures(
  features: PhotonFeature[],
  regionNames: Intl.DisplayNames,
): PhotonFeature[] {
  const uniqueByOsm = Array.from(
    new Map(
      features.map((feature) => [feature.properties.osm_id, feature]),
    ).values(),
  );
  const seen = new Set<string>();
  const deduped: PhotonFeature[] = [];
  for (const feature of uniqueByOsm) {
    const { key } = formatPlaceDisplay(feature.properties, regionNames);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(feature);
  }
  return deduped;
}

// Must match the threshold the PostgREST search filter uses.
export function isQueryLongEnough(query: string): boolean {
  return query.trim().length >= SEARCH_MIN_LENGTH;
}

export function usePhotonSearch({
  language,
  onPick,
}: {
  language?: string;
  onPick: (choice: PlaceChoice) => void;
}) {
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(false);
  const [results, setResults] = useState<PhotonFeature[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  // Tells "nothing searched yet" from "the search came back empty"; only the second shows "no results".
  const [searched, setSearched] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const abortRef = useRef<AbortController | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const onPickRef = useSyncedRef(onPick);

  const lang = useMemo(() => photonLang(language), [language]);
  const regionNames = useMemo(
    () => new Intl.DisplayNames([lang], { type: 'region' }),
    [lang],
  );

  const formatDisplay = useCallback(
    (properties: PhotonFeature['properties']) =>
      formatPlaceDisplay(properties, regionNames),
    [regionNames],
  );

  // Reset as the render that changes the query or ends the search, so no frame shows the last answer as this one's.
  const searchKey = focus && isQueryLongEnough(query) ? query : null;
  const [previousSearchKey, setPreviousSearchKey] = useState(searchKey);
  if (searchKey !== previousSearchKey) {
    setPreviousSearchKey(searchKey);
    setSearched(false);
    if (searchKey === null) {
      setResults([]);
      setActiveIndex(-1);
      setError(false);
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!focus || !isQueryLongEnough(query)) {
      // An in-flight geocode could otherwise resolve after a re-focus and show results for a cleared query.
      abortRef.current?.abort();
      return;
    }
    const trimmedQuery = query.trim();
    const timer = setTimeout(() => {
      void (async () => {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        // Once aborted, a request owns no state however it settles: a newer keystroke or a closed menu does.
        try {
          setLoading(true);
          setError(false);
          const features = await searchPhotonFeatures(trimmedQuery, {
            limit: PLACE_SUGGESTION_LIMIT,
            lang,
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;

          setResults(dedupePhotonFeatures(features, regionNames));
          setActiveIndex(-1);
        } catch (error) {
          if (controller.signal.aborted) return;
          console.error('Place search failed:', error);
          setResults([]);
          setActiveIndex(-1);
          setError(true);
        } finally {
          if (!controller.signal.aborted) {
            setLoading(false);
            setSearched(true);
          }
        }
      })();
    }, SEARCH_DEBOUNCE_MS);
    // Aborts the in-flight request too, or closing the form leaves one on the wire for nobody.
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [query, focus, lang, regionNames]);

  useEffect(() => {
    // Listens only while there is a focus state to lose, so idle clicks pay nothing.
    if (!focus) return;
    const onDocumentClick = (event: MouseEvent) => {
      // The input and the menu both render inside this anchor, whose ref is set while this listener is on.
      if (dropdownRef.current!.contains(event.target as Node)) return;
      setFocus(false);
    };
    document.addEventListener('mousedown', onDocumentClick);
    return () => document.removeEventListener('mousedown', onDocumentClick);
  }, [focus]);

  const choose = useCallback(
    (hit: PhotonFeature) => {
      setResults([]);
      setActiveIndex(-1);
      setFocus(false);
      // The one moment the app knows where the picked place is; dropped, the map would re-geocode it.
      onPickRef.current({
        label: placeLabel(hit.properties, regionNames),
        coords: coordsFromFeature(hit),
      });
    },
    [regionNames, onPickRef],
  );

  const showMenu =
    focus && (loading || error || searched || results.length > 0);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      // Here, not on blur: Chromium makes the scrolling list a tab stop, so it must be gone before focus moves.
      if (event.key === 'Tab') {
        setFocus(false);
        return;
      }
      if (event.key === 'Escape' && showMenu) {
        // Left to bubble, the keystroke reaches the modal's Escape listener and closes the whole form.
        event.preventDefault();
        event.stopPropagation();
        setFocus(false);
        return;
      }
      if (!results.length) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % results.length);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((index) =>
          index <= 0 ? results.length - 1 : index - 1,
        );
      } else if (event.key === 'Enter') {
        event.preventDefault();
        // Clamped, not branched: with nothing highlighted Enter picks the first.
        choose(results[Math.max(activeIndex, 0)]);
      }
    },
    [results, activeIndex, choose, showMenu],
  );

  return {
    setQuery,
    focus,
    setFocus,
    results,
    loading,
    error,
    searched,
    showMenu,
    activeIndex,
    dropdownRef,
    inputRef,
    menuRef,
    choose,
    onKeyDown,
    formatDisplay,
  };
}
