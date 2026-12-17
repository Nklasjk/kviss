// Shared map helpers (Leaflet is loaded as a plain script: window.L).
// Map pictures: CARTO "Voyager" tiles built on OpenStreetMap data, free with attribution.
// Players and the big screen get the version without place names, the editor the one with names.

export const SCALES = {
  by: 'I byen: 1 km unna gir halve poengene',
  region: 'I regionen: 10 km unna gir halve poengene',
  norge: 'I Norge: 50 km unna gir halve poengene',
  verden: 'I verden: 500 km unna gir halve poengene',
};
export const DEFAULT_VIEW = { lat: 64.6, lng: 13.5, zoom: 4 }; // all of Norway

const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bidragsytere &copy; <a href="https://carto.com/attributions">CARTO</a>';

export function makeMap(el, { labels = false, interactive = true, view = DEFAULT_VIEW } = {}) {
  const L = window.L;
  const map = L.map(el, {
    zoomControl: interactive,
    dragging: interactive,
    touchZoom: interactive,
    scrollWheelZoom: interactive,
    doubleClickZoom: interactive,
    boxZoom: interactive,
    keyboard: interactive,
    zoomSnap: 0.25,
    worldCopyJump: true,
  });
  L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/voyager${labels ? '' : '_nolabels'}/{z}/{x}/{y}{r}.png`, {
    subdomains: 'abcd', maxZoom: 19, attribution: ATTR,
  }).addTo(map);
  map.attributionControl.setPrefix(false);
  map.setView([view.lat ?? DEFAULT_VIEW.lat, view.lng ?? DEFAULT_VIEW.lng], view.zoom ?? DEFAULT_VIEW.zoom);
  // The container is often sized after the map is made; measure again once it is on screen.
  requestAnimationFrame(() => map.invalidateSize());
  setTimeout(() => map.invalidateSize(), 300);
  return map;
}

// The player's pin: the same marker as on the picture questions.
export const pinIcon = () => window.L.divIcon({ className: 'map-icon', html: '<span class="target-mark"></span>', iconSize: [30, 30], iconAnchor: [15, 15] });
// The right answer on the big screen.
export const goalIcon = () => window.L.divIcon({ className: 'map-icon', html: '<span class="pin-target"></span>', iconSize: [44, 44], iconAnchor: [22, 22] });
// A player's guess on the big screen.
export const dotIcon = (n) => window.L.divIcon({ className: 'map-icon', html: `<span class="pin-dot c${n % 4}"></span>`, iconSize: [18, 18], iconAnchor: [9, 9] });

export function fmtDist(km) {
  if (km == null || Number.isNaN(Number(km))) return '';
  if (km < 1) return `${Math.round(km * 1000).toLocaleString('nb-NO')} m`;
  return `${Number(km).toLocaleString('nb-NO', { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}
