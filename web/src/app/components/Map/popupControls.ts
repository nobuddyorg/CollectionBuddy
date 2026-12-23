import type { Map as LeafletMap } from 'leaflet';

/** Names a popup's close button, which Leaflet labels in English, and lets Escape close an open popup instead of the dialog around the map. */
export function attachPopupControls(
  map: LeafletMap,
  closeLabel: () => string,
): void {
  // The pin that had focus as its popup opened, which takes it back.
  let opener: HTMLElement | undefined;

  map.on('popupopen', ({ popup }) => {
    opener = document.activeElement as HTMLElement;
    popup
      .getElement()!
      .querySelector('.leaflet-popup-close-button')!
      .setAttribute('aria-label', closeLabel());
  });
  map.on('popupclose', () => {
    opener = undefined;
  });
  // Leaflet hears Escape only while the map itself has focus, never from a pin or inside a popup.
  map.on('keydown', ({ originalEvent }) => {
    if (originalEvent.key !== 'Escape' || !opener) return;
    // Read before closing, which forgets it; preventDefault() keeps the key from the dialog's own Escape.
    const returnFocusTo = opener;
    originalEvent.preventDefault();
    map.closePopup();
    returnFocusTo.focus();
  });
}
