import './fonts.js';
import './style.css';
import { CITIES, toRecord } from './config.js';
import { $, copyText, element, loadJson, seasonBadge } from './dom.js';
import { createDrawing } from './draw.js';
import { areaKm2, boundsOf, unionPolygons } from './geo.js';
import { createLayers } from './layers.js';
import { createMap } from './map.js';
import { loadPlan, savePlan } from './plan-store.js';
import { setUpReport } from './report.js';
import { setUpSearch } from './search.js';
import { decodePlan, encodePlan } from './share.js';
import { createValues } from './values.js';

const DATA_URL = `${import.meta.env.BASE_URL}data/`;
const CITY_ZOOM = 10;
const MOBILE = matchMedia('(max-width: 760px)');
const WIDE = matchMedia('(min-width: 1100px)');

window.addEventListener('unhandledrejection', ({ reason }) => {
  console.error('Unexpected failure', reason);
  $('loading').textContent =
    'Die Karte lässt sich gerade nicht laden. Bitte versuche es in ein paar Minuten noch einmal.';
});

const state = {
  mode: 'seasons',
  city: 'saigon',
  overlay: undefined,
  polygons: [],
  deletedPolygons: [],
  showTransit: false,
};

const [zones, places, cities] = await Promise.all(
  ['zones.geojson', 'overlays.geojson', 'cities.json'].map((name) => loadJson(DATA_URL + name)),
);
const [seasons, ideas] = [
  cities.filter(({ group }) => group === 'season'),
  cities.filter(({ group }) => group !== 'season'),
];

const mapView = await createMap('map', {
  onBeforeRestyle: () => drawing.pause(),
  onRestyle: () => drawing.resume(),
});
const { map } = mapView;

const layers = createLayers({
  mapView,
  state,
  zones,
  places,
  dataUrl: DATA_URL,
  getPlanTransit: () => values.planTransit,
  onOverlayMoved: render,
  onOwnMove: (polygons) => drawing.move(polygons),
  onOwnMoved: () => drawing.commitMove(),
});
const values = createValues({
  seasonStats: Object.fromEntries(seasons.map((city) => [city.id, toRecord(city)])),
  getTarget: planTarget,
  onChange: render,
});

function planTarget() {
  if (state.polygons.length) return { name: 'Eigene Zone', area: unionPolygons(state.polygons) };
  if (state.overlay)
    return {
      name: `Feld aus ${CITIES[state.overlay.city]}, hier`,
      area: unionPolygons(layers.overlayPolygons()),
    };
  return undefined;
}

// Camera ------------------------------------------------------------------

/** Keeps the map content clear of the panels. */
function padding() {
  if (MOBILE.matches) return { top: 24, left: 24, right: 24, bottom: $('panel').offsetHeight + 24 };
  return {
    top: 40,
    bottom: 40,
    left: $('controls').offsetWidth + 60,
    right: WIDE.matches ? $('values').offsetWidth + 60 : 60,
  };
}

const fit = (polygons) => map.fitBounds(boundsOf(polygons), { padding: padding(), duration: 0 });

function mapCenter() {
  const { top, bottom, left, right } = padding();
  const { clientWidth, clientHeight } = map.getContainer();
  return map
    .unproject([(left + clientWidth - right) / 2, (top + clientHeight - bottom) / 2])
    .wrap()
    .toArray();
}

function goTo(center) {
  map.jumpTo({ center, zoom: CITY_ZOOM, padding: padding() });
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  if (!state.overlay) return;
  state.overlay.center = center;
  render();
}

// Page --------------------------------------------------------------------

function renderEditHint() {
  $('edit-hint').hidden = !state.polygons.length || !$('corner-hint').hidden;
}

function rememberPlan() {
  const isPlan = state.mode === 'plan';
  const encoded = encodePlan(state);
  savePlan({ isPlan, city: state.city, plan: encoded });
  const plan = isPlan ? encoded : '';
  history.replaceState(null, '', `${location.pathname}${location.search}${plan && `#${plan}`}`);
}

function render() {
  const isPlan = state.mode === 'plan';
  for (const button of document.querySelectorAll('[data-mode]'))
    button.setAttribute('aria-pressed', button.dataset.mode === state.mode);
  for (const button of $('cities').children)
    button.setAttribute('aria-pressed', button.dataset.city === state.city);
  $('seasons-view').hidden = isPlan;
  $('plan-view').hidden = !isPlan;
  $('share').hidden = !isPlan || !planTarget();
  $('delete-zone').hidden = !state.polygons.length;
  $('corners').hidden = !state.polygons.length;
  $('fetch-zone').hidden = !state.polygons.length;
  $('undo-delete').hidden = !state.deletedPolygons.length || state.polygons.length > 0;
  renderEditHint();
  if (isPlan) values.renderPlan();
  else values.renderSeason(state.city);
  layers.render();
  rememberPlan();
}

function showCity(city) {
  state.city = city;
  render();
  fit(layers.cityPolygons(city));
}

function setMode(mode) {
  state.mode = mode;
  drawing.setEditable(mode === 'plan');
  render();
  if (mode === 'seasons') showCity(state.city);
}

function placeTemplate(city) {
  state.overlay = {
    city,
    center: state.overlay?.center ?? mapCenter(),
    rotation: state.overlay?.rotation ?? 0,
  };
  render();
  fit(layers.overlayPolygons());
}

function cityButtons(onPick) {
  return Object.entries(CITIES).map(([city, name]) => {
    const button = element(
      'button',
      { type: 'button', onclick: () => onPick(city) },
      name,
      ...seasonBadge(city),
    );
    button.dataset.city = city;
    return button;
  });
}

function setUpOverlayTools() {
  $('rotation').oninput = () => {
    state.overlay.rotation = Number($('rotation').value);
    layers.renderOverlay();
  };
  $('rotation').onchange = render;
  $('fetch-overlay').onclick = () => {
    state.overlay.center = mapCenter();
    render();
  };
  $('remove-overlay').onclick = () => {
    state.overlay = undefined;
    render();
  };
  $('adopt').onclick = () => {
    const outline = unionPolygons(layers.overlayPolygons());
    state.overlay = undefined;
    drawing.replaceAll([...state.polygons, ...outline]);
  };
}

function setUpZoneTools() {
  const isPressed = (id) => $(id).getAttribute('aria-pressed') === 'true';
  $('draw').onclick = () => (isPressed('draw') ? drawing.cancel() : drawing.startPolygon());
  $('corners').onclick = () =>
    isPressed('corners') ? drawing.cancel() : drawing.startCornerRemoval();
  $('fetch-zone').onclick = () => layers.fetchOwnZone(mapCenter());
  $('delete-zone').onclick = () => {
    state.deletedPolygons = state.polygons;
    drawing.replaceAll([]);
  };
  $('undo-delete').onclick = () => drawing.replaceAll(state.deletedPolygons);
}

function renderDrawMode(mode) {
  const isDrawing = mode === 'polygon';
  $('draw').setAttribute('aria-pressed', isDrawing);
  $('draw').textContent = isDrawing ? 'Abbrechen' : 'Zone zeichnen';
  $('draw-hint').hidden = !isDrawing;
  const isRemoving = mode === 'corners';
  $('corners').setAttribute('aria-pressed', isRemoving);
  $('corners').textContent = isRemoving ? 'Fertig' : 'Ecken löschen';
  $('corner-hint').hidden = !isRemoving;
  renderEditHint();
  mapView.setVisible('corners', isRemoving);
  layers.setOwnMovable(mode === 'select');
}

$('cities').append(...cityButtons(showCity));
$('templates').append(...cityButtons(placeTemplate));
for (const button of document.querySelectorAll('[data-mode]'))
  button.onclick = () => setMode(button.dataset.mode);
$('share').onclick = () =>
  copyText($('share'), location.href, {
    done: 'Link kopiert',
    failed: 'Kopiere den Link aus der Adresszeile',
  });
setUpOverlayTools();
setUpZoneTools();
setUpSearch(ideas, goTo);
setUpReport(() => ({ message: values.failure.message, area: areaKm2(planTarget().area) }));

const drawing = createDrawing(map, {
  onChange: (polygons) => {
    state.polygons = polygons;
    if (polygons.length) state.deletedPolygons = [];
    render();
  },
  onShape: (polygons, openCorners) => {
    layers.renderOwnLabels(polygons);
    layers.renderOpenCorners(openCorners);
  },
  onModeChange: renderDrawMode,
});

// Start -------------------------------------------------------------------

function openPlan({ overlay, polygons }) {
  if (!overlay && !polygons.length) return false;
  state.mode = 'plan';
  state.overlay = overlay;
  drawing.setEditable(true);
  drawing.replaceAll(polygons);
  fit([...state.polygons, ...(state.overlay ? layers.overlayPolygons() : [])]);
  return true;
}

/** A link wins over the remembered plan, but a link without a zone keeps the own zone. */
function openStart() {
  const linked = decodePlan(location.hash);
  const stored = loadPlan();
  const remembered = decodePlan(stored?.plan ?? '');
  const polygons =
    linked.polygons.length || !linked.overlay ? linked.polygons : remembered.polygons;
  if (openPlan({ overlay: linked.overlay, polygons })) return;
  if (stored?.isPlan && openPlan(remembered)) return;
  state.overlay = remembered.overlay;
  drawing.replaceAll(remembered.polygons);
  showCity(Object.hasOwn(CITIES, stored?.city) ? stored.city : state.city);
}

window.addEventListener('hashchange', () => openPlan(decodePlan(location.hash)));
openStart();
document.body.classList.add('ready');
