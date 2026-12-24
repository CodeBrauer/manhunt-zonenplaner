import './fonts.js';
import './compare.css';
import { CIRCLE_KM2, GROUPS, METRICS, formatDifference, hasValue, toRecord } from './config.js';
import { $, element, loadJson, seasonBadge } from './dom.js';
import { boundsCenter, boundsOf, circle } from './geo.js';
import { createFieldMap } from './map.js';
import { metricInfo } from './metric-info.js';
import { createCitySelect } from './select.js';

const DATA_URL = `${import.meta.env.BASE_URL}data/`;
const SIDES = ['a', 'b'];
const METERS_PER_DEGREE = 111195;
const MAP_MARGIN = 1.12;

const [cities, zones] = await Promise.all([
  loadJson(`${DATA_URL}cities.json`),
  loadJson(`${DATA_URL}zones.geojson`),
]);
const places = cities.map((city) => ({ ...city, record: toRecord(city) }));
const placeById = new Map(places.map((place) => [place.id, place]));
const zonesByCity = Map.groupBy(zones.features, (feature) => feature.properties.city);

const fieldOf = (place) =>
  zonesByCity.get(place.id) ?? [
    {
      type: 'Feature',
      properties: { zone: 'Vergleichskreis', kind: 'field', color: '#1e88e5', areaKm2: CIRCLE_KM2 },
      geometry: { type: 'Polygon', coordinates: circle(place.center, CIRCLE_KM2) },
    },
  ];

// Two places --------------------------------------------------------------

const selected = { a: 'saigon', b: 'istanbul' };

function readHash() {
  const params = new URLSearchParams(location.hash.slice(1));
  for (const side of SIDES) if (placeById.has(params.get(side))) selected[side] = params.get(side);
}

function plannerLink() {
  const [old, idea] = [selected.a, selected.b]
    .map((id) => placeById.get(id))
    .sort((x, y) => (y.group === 'season') - (x.group === 'season'));
  if (old.group !== 'season' || idea.group === 'season') return undefined;
  return {
    url: `index.html#feld=${old.id},${idea.center[1]},${idea.center[0]},0`,
    text: `Spielfeld aus ${old.name} auf ${idea.name} legen`,
  };
}

const verdictOf = (metric, value, other) => {
  if (
    !metric.better ||
    !hasValue(value) ||
    !hasValue(other) ||
    metric.format(value) === metric.format(other)
  )
    return '';
  return value > other === (metric.better === 'high') ? 'good' : 'bad';
};

const checkIcon = () =>
  element('span', {
    className: 'check',
    innerHTML:
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8.5l3.5 3.5 7.5-8"/></svg><span class="sr">besser</span>',
  });

function duelCell(metric, value, other) {
  if (!hasValue(value)) return element('td', { className: 'side', textContent: 'keine Angabe' });
  const verdict = verdictOf(metric, value, other);
  const bar = element('div', { className: 'bar' });
  bar.style.width = `${(value / Math.max(value, hasValue(other) ? other : value, Number.EPSILON)) * 100}%`;
  return element(
    'td',
    { className: `side ${verdict}` },
    element(
      'div',
      { className: 'value' },
      metric.format(value),
      ...(verdict === 'good' ? [checkIcon()] : []),
    ),
    bar,
  );
}

function renderDuel() {
  const [a, b] = SIDES.map((side) => placeById.get(selected[side]));
  $('duel').replaceChildren(
    element(
      'thead',
      {},
      element(
        'tr',
        {},
        element('th', { scope: 'col', textContent: 'Wert' }),
        ...[a, b].map(({ id, name }) =>
          element('th', { scope: 'col', className: 'side' }, name, ' ', ...seasonBadge(id)),
        ),
        element(
          'th',
          { scope: 'col', className: 'difference' },
          'Unterschied',
          element('small', { textContent: `${b.name} minus ${a.name}` }),
        ),
      ),
    ),
    element(
      'tbody',
      {},
      ...METRICS.map((metric) => {
        const values = [a, b].map(({ record }) => metric.value(record));
        return element(
          'tr',
          {},
          element('th', { scope: 'row' }, metric.label, ...metricInfo(metric)),
          ...values.map((value, i) => duelCell(metric, value, values[1 - i])),
          element('td', {
            className: 'difference',
            textContent: formatDifference(metric, ...values) ?? '–',
          }),
        );
      }),
    ),
  );
  const link = plannerLink();
  $('planner').hidden = !link;
  if (link) Object.assign($('planner'), { href: link.url, textContent: link.text });
}

const maps = {};

/** Both maps use the same scale on the ground. Mercator maps need a different zoom for that at each latitude. */
const zoomShift = (from, to) =>
  Math.log2(
    Math.cos((to.getCenter().lat * Math.PI) / 180) /
      Math.cos((from.getCenter().lat * Math.PI) / 180),
  );

function sizeMeters([[west, south], [east, north]]) {
  return [
    (east - west) * METERS_PER_DEGREE * Math.cos((((south + north) / 2) * Math.PI) / 180),
    (north - south) * METERS_PER_DEGREE,
  ];
}

function renderMaps() {
  const fields = SIDES.map((side) => fieldOf(placeById.get(selected[side])));
  const polygons = fields.map((features) => features.map((f) => f.geometry.coordinates));
  const sizes = polygons.map((items) => sizeMeters(boundsOf(items)));
  const { clientWidth, clientHeight } = maps.a.map.getContainer();
  const metersPerPixel =
    MAP_MARGIN *
    Math.max(...sizes.flatMap(([width, height]) => [width / clientWidth, height / clientHeight]));
  SIDES.forEach((side, i) => {
    const center = boundsCenter(polygons[i]);
    maps[side].setZones(fields[i]);
    maps[side].map.jumpTo({
      center,
      zoom: Math.log2(
        (360 * METERS_PER_DEGREE * Math.cos((center[1] * Math.PI) / 180)) / (512 * metersPerPixel),
      ),
    });
  });
}

function show() {
  for (const side of SIDES) selects[side].setValue(selected[side], true);
  history.replaceState(null, '', `#${new URLSearchParams(selected)}`);
  renderDuel();
  if (maps.b) renderMaps();
}

// All cities --------------------------------------------------------------

const NAME_COLUMN = 'name';
const sorting = { key: NAME_COLUMN, isDescending: false };

/** Position of each value among all cities, from 0 (worst) to 1 (best). Equal values share a position. */
const shades = new Map(
  METRICS.filter(({ better }) => better).map((metric) => {
    const values = places
      .map(({ record }) => metric.value(record))
      .filter(hasValue)
      .sort((x, y) => x - y);
    const position = (value) =>
      (values.indexOf(value) + values.lastIndexOf(value)) / 2 / (values.length - 1);
    return [
      metric.key,
      new Map(
        values.map((value) => [
          value,
          metric.better === 'high' ? position(value) : 1 - position(value),
        ]),
      ),
    ];
  }),
);

function shadeOf(metric, value) {
  const shade = shades.get(metric.key)?.get(value);
  if (shade === undefined) return '';
  const strength = Math.round(Math.abs(shade - 0.5) * 200);
  return `color-mix(in oklab, var(--${shade > 0.5 ? 'good' : 'bad'}) ${strength}%, var(--ground))`;
}

function sortedPlaces() {
  const metric = METRICS.find(({ key }) => key === sorting.key);
  const direction = sorting.isDescending ? -1 : 1;
  return places.toSorted((x, y) => {
    if (!metric) return direction * x.name.localeCompare(y.name, 'de');
    const [first, second] = [x, y].map(({ record }) => metric.value(record));
    if (!hasValue(first) || !hasValue(second)) return hasValue(second) - hasValue(first);
    return direction * (first - second);
  });
}

function sortBy(key) {
  sorting.isDescending = sorting.key === key ? !sorting.isDescending : key !== NAME_COLUMN;
  sorting.key = key;
  renderAll();
  document.querySelector(`#all button[data-key="${key}"]`).focus();
}

const BETTER_LABELS = { high: 'mehr ist besser', low: 'weniger ist besser' };

function headerCell(key, label, better, info = []) {
  const button = element(
    'button',
    { type: 'button', onclick: () => sortBy(key) },
    element('span', { className: 'label', textContent: label }),
    ...(better ? [element('small', { textContent: BETTER_LABELS[better] })] : []),
  );
  button.dataset.key = key;
  const cell = element('th', { scope: 'col' }, button, ...info);
  if (sorting.key === key)
    cell.setAttribute('aria-sort', sorting.isDescending ? 'descending' : 'ascending');
  return cell;
}

function cityRow(place) {
  const link = element('a', {
    href: `#${new URLSearchParams({ a: selected.a, b: place.id })}`,
    textContent: place.name,
    title: 'Oben vergleichen',
  });
  link.onclick = (event) => {
    event.preventDefault();
    selected.b = place.id;
    show();
    $('two').scrollIntoView();
  };
  return element(
    'tr',
    {},
    element(
      'th',
      { scope: 'row' },
      link,
      ' ',
      ...seasonBadge(place.id),
      element('small', { textContent: place.country }),
    ),
    ...METRICS.map((metric) => {
      const value = metric.value(place.record);
      const cell = element('td', { textContent: hasValue(value) ? metric.format(value) : '–' });
      cell.style.background = shadeOf(metric, value);
      if (metric.key === 'crime' && place.crimeNote)
        cell.append(element('small', { textContent: place.crimeNote }));
      return cell;
    }),
  );
}

function renderAll() {
  const query = $('filter').value.trim().toLocaleLowerCase('de');
  const group = $('group').value;
  const rows = sortedPlaces().filter(
    (place) =>
      (!group || place.group === group || place.group === 'season') &&
      `${place.name} ${place.country}`.toLocaleLowerCase('de').includes(query),
  );
  $('all').replaceChildren(
    element(
      'thead',
      {},
      element(
        'tr',
        {},
        headerCell(NAME_COLUMN, 'Stadt'),
        ...METRICS.map((metric) =>
          headerCell(metric.key, metric.label, metric.better, metricInfo(metric)),
        ),
      ),
    ),
    element('tbody', {}, ...rows.map(cityRow)),
  );
  $('count').textContent = rows.length === 1 ? '1 Stadt' : `${rows.length} Städte`;
}

// Start -------------------------------------------------------------------

readHash();
const selects = Object.fromEntries(
  SIDES.map((side) => [
    side,
    createCitySelect($(`place-${side}`), cities, {
      onChange: (id) => {
        selected[side] = id;
        show();
      },
    }),
  ]),
);
$('swap').onclick = () => {
  [selected.a, selected.b] = [selected.b, selected.a];
  show();
};
$('group').append(
  ...Object.entries(GROUPS)
    .filter(([group]) => group !== 'season')
    .map(([value, label]) => element('option', { value, textContent: label })),
);
$('group').onchange = renderAll;
$('filter').oninput = renderAll;
window.addEventListener('hashchange', () => {
  readHash();
  show();
});
show();
renderAll();

try {
  for (const side of SIDES)
    maps[side] = await createFieldMap(`map-${side}`, $(`map-${side}`).ariaLabel);
  for (const [from, to] of [
    [maps.a.map, maps.b.map],
    [maps.b.map, maps.a.map],
  ]) {
    from.on('zoom', ({ originalEvent }) => {
      if (originalEvent) to.setZoom(from.getZoom() + zoomShift(from, to));
    });
  }
  renderMaps();
} catch (error) {
  console.error('Maps failed', error);
  $('map-error').hidden = false;
}
