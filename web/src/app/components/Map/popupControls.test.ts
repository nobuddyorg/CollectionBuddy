// @vitest-environment jsdom
import L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { attachPopupControls } from './popupControls';

let map: L.Map;
let pin: L.Marker;

/** Presses `key` where the focus is, and says whether the dialog around the map would still hear it. */
function pressed(key: string): { reachesTheDialog: boolean } {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
  });
  document.activeElement!.dispatchEvent(event);
  return { reachesTheDialog: !event.defaultPrevented };
}

const closeButton = () =>
  document.querySelector<HTMLElement>('.leaflet-popup-close-button')!;

// Leaflet itself, not a fake: the close button's markup and which element hears a key are its own.
describe('attachPopupControls', () => {
  beforeEach(() => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    map = L.map(container, { fadeAnimation: false }).setView([50.7, 7.1], 5);
    attachPopupControls(map, () => 'Schließen');
    pin = L.marker([50.7, 7.1], { alt: 'Bonn' }).addTo(map).bindPopup('Bonn');
    pin.getElement()!.focus();
  });

  afterEach(() => {
    map.remove();
    document.body.replaceChildren();
  });

  it("names the popup's close button in the app's language", () => {
    pin.openPopup();

    expect(closeButton().getAttribute('aria-label')).toBe('Schließen');
  });

  it('closes the popup on Escape from the pin, and keeps the key from the dialog', () => {
    pin.openPopup();

    expect(pressed('Escape')).toEqual({ reachesTheDialog: false });
    expect(pin.isPopupOpen()).toBe(false);
    expect(document.activeElement).toBe(pin.getElement());
  });

  it('gives the focus back to the pin on Escape from inside the popup', () => {
    pin.openPopup();
    closeButton().focus();

    expect(pressed('Escape')).toEqual({ reachesTheDialog: false });
    expect(pin.isPopupOpen()).toBe(false);
    expect(document.activeElement).toBe(pin.getElement());
  });

  it('leaves Escape to the dialog when no popup was opened', () => {
    expect(pressed('Escape')).toEqual({ reachesTheDialog: true });
  });

  it('leaves Escape to the dialog once the popup is closed again', () => {
    pin.openPopup();
    pin.closePopup();

    expect(pressed('Escape')).toEqual({ reachesTheDialog: true });
  });

  it('leaves every other key alone while a popup is open', () => {
    pin.openPopup();

    expect(pressed('Tab')).toEqual({ reachesTheDialog: true });
    expect(pin.isPopupOpen()).toBe(true);
  });
});
