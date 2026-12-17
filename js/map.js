// Shared map helpers. Leaflet (window.L) draws markers, lines and handles taps;
// the map itself comes from OpenFreeMap (free, no key, OpenStreetMap data) as vector tiles,
// drawn by MapLibre. Because the tiles are vectors, the place names can be switched off.

export const SCALES = {
  by: 'I byen: 1 km unna gir halve poengene',
  region: 'I regionen: 10 km unna gir halve poengene',
  norge: 'I Norge: 50 km unna gir halve poengene',
  verden: 'I verden: 500 km unna gir halve poengene',
};
export const DEFAULT_VIEW = { lat: 64.6, lng: 13.5, zoom: 4 }; // all of Norway

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const ATTR = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

// MapLibre is large, so it is only fetched the first time a map is shown.
let libs = null;
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(`Kunne ikke laste ${src}`));
    document.head.appendChild(s);
  });
}
function loadCss(href) {
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = href;
  document.head.appendChild(l);
}
export function loadMapLibs() {
  if (!libs) {
    const base = new URL('./vendor/maplibre/', import.meta.url).href;
    loadCss(base + 'maplibre-gl.css');
    libs = loadScript(base + 'maplibre-gl.js').then(() => loadScript(base + 'leaflet-maplibre-gl.js'));
  }
  return libs;
}

export async function makeMap(el, { labels = false, interactive = true, view = DEFAULT_VIEW } = {}) {
  await loadMapLibs();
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
    attributionControl: true,
  });
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution(ATTR);
  // The view must be set before the map layer is added, so the layer is created at once.
  map.setView([view.lat ?? DEFAULT_VIEW.lat, view.lng ?? DEFAULT_VIEW.lng], view.zoom ?? DEFAULT_VIEW.zoom);
  const gl = L.maplibreGL({ style: STYLE, interactive: false }).addTo(map);
  if (!labels) {
    // Hide every text and icon layer: roads, water and land stay, names go.
    const hide = () => {
      const m = gl.getMaplibreMap();
      for (const layer of m.getStyle()?.layers || []) {
        if (layer.type === 'symbol' && m.getLayoutProperty(layer.id, 'visibility') !== 'none') {
          m.setLayoutProperty(layer.id, 'visibility', 'none');
        }
      }
    };
    const m = gl.getMaplibreMap();
    if (m) {
      m.on('styledata', hide);
      if (m.isStyleLoaded()) hide();
    }
  }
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
