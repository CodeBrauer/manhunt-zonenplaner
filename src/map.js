import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { labelPoint } from './geo.js';
import { NIGHT_AREA_COLORS, OWN_COLOR, PLACES, TRANSIT } from './config.js';

maplibregl.setWorkerUrl(workerUrl);

const BASEMAPS = [
  {
    name: 'openfreemap',
    style: 'https://tiles.openfreemap.org/styles/positron',
    font: ['Noto Sans Bold'],
  },
  {
    name: 'versatiles',
    style: 'https://tiles.versatiles.org/assets/styles/gray/style.json',
    font: ['noto_sans_bold'],
  },
];
const START_CENTER = [106.68, 10.81]; // Saigon
// Keeps the size below the handle, which sits on the same point.
const OWN_LABEL_OFFSET_EM = 1.5;
const STYLE_TIMEOUT_MS = 6000;
const TILE_ERRORS_BEFORE_SWITCH = 4;
const LOCALE = {
  'AttributionControl.ToggleAttribution': 'Quellenangaben ein- und ausblenden',
  'Map.Title': 'Karte',
  'Marker.Title': 'Markierung',
  'NavigationControl.ResetBearing': 'Karte drehen, Klick richtet sie nach Norden aus',
  'NavigationControl.ZoomIn': 'Vergrößern',
  'NavigationControl.ZoomOut': 'Verkleinern',
  'Popup.Close': 'Schließen',
};
const EMPTY = { type: 'FeatureCollection', features: [] };

async function loadStyle(basemap) {
  const response = await fetch(basemap.style, { signal: AbortSignal.timeout(STYLE_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Style request failed with ${response.status}`);
  const style = await response.json();
  const source = Object.values(style.sources).find((s) => s.type === 'vector');
  if (source?.url) {
    const tileJson = await fetch(source.url, { signal: AbortSignal.timeout(STYLE_TIMEOUT_MS) });
    if (!tileJson.ok) throw new Error(`TileJSON request failed with ${tileJson.status}`);
  }
  return style;
}

async function firstWorkingBasemap(candidates) {
  for (const basemap of candidates) {
    try {
      return { basemap, style: await loadStyle(basemap) };
    } catch (error) {
      console.warn(`Basemap ${basemap.name} is not available`, error);
    }
  }
  throw new Error('No basemap available');
}

const zoneLabels = (features) => ({
  type: 'FeatureCollection',
  features: features.map((feature) => ({
    type: 'Feature',
    properties: feature.properties,
    geometry: { type: 'Point', coordinates: labelPoint(feature.geometry.coordinates) },
  })),
});

const visible = (isVisible) => (isVisible ? 'visible' : 'none');

function zoneLayers(source, font, below) {
  return [
    [
      {
        id: `${source}-fill`,
        type: 'fill',
        source,
        paint: {
          'fill-color': ['get', 'color'],
          'fill-opacity': ['match', ['get', 'kind'], 'center', 0.15, 0.35],
        },
      },
      below,
    ],
    [
      {
        id: `${source}-line`,
        type: 'line',
        source,
        layout: { 'line-join': 'round' },
        paint: { 'line-color': '#111', 'line-width': 2 },
      },
      below,
    ],
    [
      {
        id: `${source}-label`,
        type: 'symbol',
        source: `${source}-labels`,
        layout: {
          'text-field': [
            'concat',
            ['get', 'zone'],
            '\n',
            ['to-string', ['round', ['get', 'areaKm2']]],
            ' km²',
          ],
          'text-font': font,
          'text-size': 14,
          'text-max-width': 8,
        },
        paint: { 'text-color': '#111', 'text-halo-color': '#fff', 'text-halo-width': 2 },
      },
    ],
  ];
}

function transitLayers(font) {
  const color = [
    'match',
    ['get', 'kind'],
    ...Object.entries(TRANSIT).flatMap(([kind, t]) => [kind, t.color]),
    '#555',
  ];
  return [
    [
      {
        id: 'transit-casing',
        type: 'line',
        source: 'transit',
        filter: ['!=', ['geometry-type'], 'Point'],
        paint: {
          'line-color': '#fff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.5, 14, 6],
        },
      },
    ],
    [
      {
        id: 'transit-line',
        type: 'line',
        source: 'transit',
        filter: ['all', ['!=', ['geometry-type'], 'Point'], ['!=', ['get', 'kind'], 'ferry']],
        paint: {
          'line-color': color,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.4, 14, 3.5],
        },
      },
    ],
    [
      {
        id: 'transit-ferry',
        type: 'line',
        source: 'transit',
        filter: ['==', ['get', 'kind'], 'ferry'],
        paint: { 'line-color': TRANSIT.ferry.color, 'line-width': 1.8, 'line-dasharray': [2, 2] },
      },
    ],
    [
      {
        id: 'transit-station',
        type: 'circle',
        source: 'transit',
        minzoom: 10.5,
        filter: ['==', ['get', 'kind'], 'station'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 2, 14, 5],
          'circle-color': '#fff',
          'circle-stroke-color': '#222',
          'circle-stroke-width': 1.5,
        },
      },
    ],
    [
      {
        id: 'transit-name',
        type: 'symbol',
        source: 'transit',
        minzoom: 12.5,
        filter: ['==', ['get', 'kind'], 'station'],
        layout: {
          'text-field': ['get', 'name'],
          'text-font': font,
          'text-size': 12,
          'text-anchor': 'top',
          'text-offset': [0, 0.6],
        },
        paint: { 'text-color': '#222', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
      },
    ],
  ];
}

function placeLayers(font) {
  const night = (color, other) => ['match', ['get', 'when'], 'night', color, other];
  return Object.entries(PLACES).flatMap(([kind, place]) => {
    const base = { source: 'places', filter: ['==', ['get', 'kind'], kind] };
    const shapes = place.isArea
      ? [
          {
            id: `${kind}-area`,
            type: 'fill',
            ...base,
            paint: {
              'fill-color': night(NIGHT_AREA_COLORS.fill, place.color),
              'fill-opacity': 0.45,
            },
          },
          {
            id: `${kind}-line`,
            type: 'line',
            ...base,
            paint: {
              'line-color': night(NIGHT_AREA_COLORS.fill, place.color),
              'line-width': 2.5,
              'line-dasharray': [2, 1],
            },
          },
        ]
      : [
          {
            id: `${kind}-point`,
            type: 'circle',
            ...base,
            paint: {
              'circle-color': place.color,
              'circle-radius': 9,
              'circle-stroke-color': '#fff',
              'circle-stroke-width': 3,
            },
          },
        ];
    const offset = place.labelAbove ? -1.1 : 1.1;
    const anchor = place.labelAbove ? 'bottom' : 'top';
    const label = {
      id: `${kind}-label`,
      type: 'symbol',
      ...base,
      layout: {
        'text-field': ['get', 'title'],
        'text-font': font,
        'text-size': 13,
        'text-max-width': 9,
        'text-offset': [0, place.isArea ? 0 : offset],
        'text-anchor': place.isArea ? 'center' : anchor,
      },
      paint: {
        'text-color': place.isArea ? night(NIGHT_AREA_COLORS.text, place.color) : place.color,
        'text-halo-color': '#fff',
        'text-halo-width': 2,
      },
    };
    return [...shapes, label].map((layer) => [layer]);
  });
}

/**
 * Create the map. Data and visibility are remembered here, so everything can be drawn again
 * after a switch to the fallback basemap.
 */
export async function createMap(container, { onBeforeRestyle, onRestyle }) {
  const forced = new URLSearchParams(location.search).get('karte');
  const start = Math.max(
    0,
    BASEMAPS.findIndex(({ name }) => name === forced),
  );
  let { basemap, style } = await firstWorkingBasemap(BASEMAPS.slice(start));
  const map = new maplibregl.Map({
    container,
    style,
    locale: LOCALE,
    center: START_CENTER,
    zoom: 10,
    attributionControl: { compact: true },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'bottom-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

  const data = {
    seasons: EMPTY,
    'seasons-labels': EMPTY,
    overlay: EMPTY,
    'overlay-labels': EMPTY,
    own: EMPTY,
    'own-labels': EMPTY,
    corners: EMPTY,
    'open-corners': EMPTY,
    transit: EMPTY,
    places: EMPTY,
  };
  const visibility = new Map([['corners', false]]);
  const groupOf = (id) => id.slice(0, id.lastIndexOf('-'));

  function addLayers() {
    const below = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id;
    for (const [id, content] of Object.entries(data))
      map.addSource(id, { type: 'geojson', data: content });
    const layers = [
      ...zoneLayers('seasons', basemap.font, below),
      ...zoneLayers('overlay', basemap.font, below),
      [
        {
          id: 'own-fill',
          type: 'fill',
          source: 'own',
          paint: { 'fill-color': OWN_COLOR, 'fill-opacity': 0.18 },
        },
        below,
      ],
      [
        {
          id: 'own-line',
          type: 'line',
          source: 'own',
          paint: { 'line-color': OWN_COLOR, 'line-width': 3 },
        },
      ],
      ...transitLayers(basemap.font),
      ...placeLayers(basemap.font),
      [
        {
          id: 'own-label',
          type: 'symbol',
          source: 'own-labels',
          layout: {
            'text-field': ['get', 'text'],
            'text-font': basemap.font,
            'text-size': 16,
            'text-anchor': 'top',
            'text-offset': [0, OWN_LABEL_OFFSET_EM],
            'text-allow-overlap': true,
          },
          paint: { 'text-color': OWN_COLOR, 'text-halo-color': '#fff', 'text-halo-width': 2 },
        },
      ],
      ...['corners', 'open-corners'].map((source) => [
        {
          id: `${source}-point`,
          type: 'circle',
          source,
          paint: {
            'circle-radius': 9,
            'circle-color': '#fff',
            'circle-stroke-color': OWN_COLOR,
            'circle-stroke-width': 3,
          },
        },
      ]),
    ];
    for (const [layer, before] of layers) {
      map.addLayer(
        {
          ...layer,
          layout: {
            ...layer.layout,
            visibility: visible(visibility.get(groupOf(layer.id)) ?? true),
          },
        },
        before,
      );
    }
  }

  await new Promise((resolve) => {
    map.once('style.load', resolve);
  });
  addLayers();

  let tileErrors = 0;
  let isSwitching = false;
  map.on('sourcedata', (event) => {
    if (event.tile && !(event.sourceId in data)) tileErrors = 0;
  });
  map.on('error', async ({ error, sourceId }) => {
    console.warn('Map error', error);
    if (!sourceId || sourceId in data || isSwitching || ++tileErrors < TILE_ERRORS_BEFORE_SWITCH)
      return;
    const next = BASEMAPS.slice(BASEMAPS.indexOf(basemap) + 1);
    if (!next.length) return;
    isSwitching = true;
    try {
      ({ basemap, style } = await firstWorkingBasemap(next));
      onBeforeRestyle();
      map.setStyle(style, { diff: false });
      await new Promise((resolve) => {
        map.once('style.load', resolve);
      });
      addLayers();
      onRestyle();
    } catch (switchError) {
      console.error('Could not switch the basemap', switchError);
    } finally {
      tileErrors = 0;
      isSwitching = false;
    }
  });

  const hitLayers = Object.entries(PLACES).map(
    ([kind, place]) => `${kind}-${place.isArea ? 'area' : 'point'}`,
  );
  map.on('click', hitLayers, ({ features, lngLat }) => {
    const { title, note } = features[0].properties;
    const content = document.createElement('div');
    const heading = document.createElement('strong');
    heading.textContent = title;
    content.append(heading, document.createElement('br'), note);
    new maplibregl.Popup({ maxWidth: '260px' }).setLngLat(lngLat).setDOMContent(content).addTo(map);
  });
  map.on('mouseenter', hitLayers, () => {
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', hitLayers, () => {
    map.getCanvas().style.cursor = '';
  });

  function setData(id, content) {
    data[id] = content ?? EMPTY;
    map.getSource(id)?.setData(data[id]);
  }

  return {
    map,
    setData,
    setZones(id, features) {
      setData(id, { type: 'FeatureCollection', features });
      setData(`${id}-labels`, zoneLabels(features));
    },
    setVisible(group, isVisible) {
      visibility.set(group, isVisible);
      for (const { id } of map.getStyle().layers) {
        if (groupOf(id) === group) map.setLayoutProperty(id, 'visibility', visible(isVisible));
      }
    },
    createMarker: (element) => new maplibregl.Marker({ element, draggable: true }),
  };
}

/** A small map that only shows a play area. */
export async function createFieldMap(container, title) {
  const { basemap, style } = await firstWorkingBasemap(BASEMAPS);
  const map = new maplibregl.Map({
    container,
    style,
    locale: { ...LOCALE, 'Map.Title': title },
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'top-right');
  await new Promise((resolve) => {
    map.once('style.load', resolve);
  });
  const below = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id;
  for (const id of ['field', 'field-labels']) map.addSource(id, { type: 'geojson', data: EMPTY });
  for (const [layer, before] of zoneLayers('field', basemap.font, below))
    map.addLayer(layer, before);
  return {
    map,
    setZones(features) {
      map.getSource('field').setData({ type: 'FeatureCollection', features });
      map.getSource('field-labels').setData(zoneLabels(features));
    },
  };
}
