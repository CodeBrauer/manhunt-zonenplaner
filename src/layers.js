import { MISSING_PLACES, PLACES, TRANSIT } from './config.js';
import { $, element, loadJson } from './dom.js';
import { areaKm2, boundsCenter, labelPoint, moveRing, unionPolygons } from './geo.js';

const MIN_LABEL_KM2 = 0.1;
const HANDLE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l4 4h-3v5h5V8l4 4-4 4v-3h-5v5h3l-4 4-4-4h3v-5H6v3l-4-4 4-4v3h5V6H8z"/></svg>';

const smallArea = new Intl.NumberFormat('de-DE', { maximumSignificantDigits: 2 });
const formatArea = (km2) =>
  `${km2 < 10 ? smallArea.format(km2) : Math.round(km2).toLocaleString('de-DE')} km²`;

/**
 * Everything drawn on top of the basemap. Reads `state`, only moving the old play area changes it.
 * While the own zone is dragged, onOwnMove(polygons) gets its new place, onOwnMoved() ends the move.
 * getPlanTransit() returns the transit lines of the own plan, if there are any.
 */
export function createLayers({
  mapView,
  state,
  zones,
  places,
  dataUrl,
  getPlanTransit,
  onOverlayMoved,
  onOwnMove,
  onOwnMoved,
}) {
  const zonesByCity = Map.groupBy(zones.features, (feature) => feature.properties.city);
  const cityPolygons = (city) =>
    zonesByCity.get(city).map((feature) => feature.geometry.coordinates);
  const centers = Object.fromEntries(
    [...zonesByCity.keys()].map((city) => [city, boundsCenter(cityPolygons(city))]),
  );

  // Old play area on another city

  function overlayFeatures() {
    const { city, center, rotation } = state.overlay;
    return zonesByCity.get(city).map((feature) => ({
      ...feature,
      geometry: {
        type: 'Polygon',
        coordinates: feature.geometry.coordinates.map((ring) =>
          moveRing(ring, centers[city], center, rotation),
        ),
      },
    }));
  }

  const createHandle = (title, className = '') =>
    mapView.createMarker(
      element('div', { className: `handle ${className}`, title, innerHTML: HANDLE_ICON }),
    );

  const handle = createHandle('Spielfeld verschieben');
  handle.on('drag', () => {
    const { lng, lat } = handle.getLngLat();
    state.overlay.center = [lng, lat];
    mapView.setZones('overlay', overlayFeatures());
  });
  handle.on('dragend', onOverlayMoved);

  function renderOverlay() {
    const isVisible = state.mode === 'plan' && Boolean(state.overlay);
    mapView.setZones('overlay', isVisible ? overlayFeatures() : []);
    if (isVisible) handle.setLngLat(state.overlay.center).addTo(mapView.map);
    else handle.remove();
    $('overlay-tools').hidden = !state.overlay;
    if (state.overlay) {
      $('rotation').value = state.overlay.rotation;
      $('rotation-value').textContent = `${state.overlay.rotation}°`;
    }
    for (const button of $('templates').children)
      button.setAttribute('aria-pressed', button.dataset.city === state.overlay?.city);
  }

  // Own zone

  const ownHandle = createHandle('Eigene Zone verschieben', 'own');
  let ownAnchor;
  let isOwnMovable = false;
  let isOwnMoving = false;

  function renderOwnHandle() {
    if (isOwnMovable && ownAnchor) ownHandle.setLngLat(ownAnchor).addTo(mapView.map);
    else ownHandle.remove();
  }

  function moveOwnZone(to) {
    const polygons = state.polygons.map((rings) =>
      rings.map((ring) => moveRing(ring, ownAnchor, to, 0)),
    );
    renderOwnOutline(polygons);
    onOwnMove(polygons);
  }

  ownHandle.on('dragstart', () => {
    isOwnMoving = true;
  });
  ownHandle.on('drag', () => moveOwnZone(ownHandle.getLngLat().wrap().toArray()));
  ownHandle.on('dragend', () => {
    isOwnMoving = false;
    onOwnMoved();
  });

  function renderOwnOutline(polygons) {
    mapView.setData('own', {
      type: 'Feature',
      properties: {},
      geometry: { type: 'MultiPolygon', coordinates: unionPolygons(polygons) },
    });
  }

  function renderOwnZone() {
    const corners = state.polygons.flatMap(([outer]) => outer.slice(1));
    mapView.setData('corners', {
      type: 'Feature',
      properties: {},
      geometry: { type: 'MultiPoint', coordinates: corners },
    });
    renderOwnOutline(state.polygons);
  }

  const renderOpenCorners = (corners) =>
    mapView.setData('open-corners', {
      type: 'Feature',
      properties: {},
      geometry: { type: 'MultiPoint', coordinates: corners },
    });

  /** Overlapping polygons count once, so the labels add up to the area in the panel. */
  function renderOwnLabels(polygons) {
    const parts = unionPolygons(polygons)
      .map((rings) => ({ area: areaKm2([rings]), point: labelPoint(rings) }))
      .toSorted((a, b) => b.area - a.area);
    mapView.setData('own-labels', {
      type: 'FeatureCollection',
      features: parts
        .filter(({ area }) => area >= MIN_LABEL_KM2)
        .map(({ area, point }) => ({
          type: 'Feature',
          properties: { text: formatArea(area) },
          geometry: { type: 'Point', coordinates: point },
        })),
    });
    if (isOwnMoving) return;
    ownAnchor = parts[0]?.point;
    renderOwnHandle();
  }

  // Headquarters, start and no-go areas

  function renderPlaces() {
    for (const kind of Object.keys(PLACES)) {
      const input = $(`place-${kind}`);
      const isKnown = places.features.some(
        ({ properties }) => properties.city === state.city && properties.kind === kind,
      );
      input.disabled = !isKnown;
      input.parentElement.classList.toggle('missing', !isKnown);
      input.parentElement.querySelector('small').textContent = isKnown
        ? ''
        : (MISSING_PLACES[state.city]?.[kind] ?? 'nicht bekannt');
      mapView.setVisible(kind, state.mode === 'seasons' && input.checked);
    }
  }

  function placeSwitch([kind, { label, color, isArea }]) {
    const swatch = element('i', { className: isArea ? 'area' : '' });
    swatch.style.background = color;
    const input = element('input', {
      type: 'checkbox',
      id: `place-${kind}`,
      onchange: renderPlaces,
    });
    return element(
      'label',
      {},
      input,
      swatch,
      element('span', { textContent: label }),
      element('small'),
    );
  }

  // Public transport

  const transitCache = new Map();

  async function loadSeasonTransit(city) {
    if (!transitCache.has(city))
      transitCache.set(city, loadJson(`${dataUrl}transit-${city}.geojson`));
    try {
      return await transitCache.get(city);
    } catch (error) {
      console.error('Transit data failed', error);
      transitCache.delete(city);
      return undefined;
    }
  }

  function transitLegendItem([, { label, color }]) {
    const swatch = element('i', { className: 'line' });
    swatch.style.background = color;
    return element('li', {}, swatch, label);
  }

  async function renderTransit() {
    mapView.setVisible('transit', state.showTransit);
    const isPlan = state.mode === 'plan';
    const { city } = state;
    let transit = isPlan ? getPlanTransit() : undefined;
    if (!isPlan && state.showTransit) {
      transit = await loadSeasonTransit(city);
      if (state.mode !== 'seasons' || state.city !== city) return;
    }
    mapView.setData('transit', transit);
    const kinds = new Set(transit?.features.map((f) => f.properties.kind));
    const legend = Object.entries(TRANSIT).filter(([kind]) => state.showTransit && kinds.has(kind));
    $('transit-legend').replaceChildren(...legend.map(transitLegendItem));
    $('transit-hint').textContent =
      isPlan && state.showTransit && !transit ? 'Erscheint, sobald du die Werte berechnest.' : '';
  }

  $('places').append(...Object.entries(PLACES).map(placeSwitch));
  $('transit').onchange = () => {
    state.showTransit = $('transit').checked;
    renderTransit();
  };
  mapView.setZones('seasons', zones.features);
  mapView.setData('places', places);

  return {
    cityPolygons,
    overlayPolygons: () => overlayFeatures().map((feature) => feature.geometry.coordinates),
    renderOverlay,
    renderOwnLabels,
    renderOpenCorners,
    setOwnMovable(value) {
      isOwnMovable = value;
      renderOwnHandle();
    },
    fetchOwnZone(center) {
      moveOwnZone(center);
      onOwnMoved();
    },
    render() {
      mapView.setVisible('seasons', state.mode === 'seasons');
      mapView.setVisible('own', state.mode === 'plan');
      renderOwnZone();
      renderOverlay();
      renderPlaces();
      renderTransit();
    },
  };
}
