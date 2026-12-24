export const CITIES = { wien: 'Wien', bangkok: 'Bangkok', newyork: 'New York', saigon: 'Saigon' };

export const PLACES = {
  hq: { label: 'Hunter HQ', color: '#c62828' },
  control: { label: 'Spielleitung', color: '#1565c0', labelAbove: true },
  nogo: { label: 'No-Go-Areas', color: '#d50000', isArea: true },
  start: { label: 'Startposition', color: '#00796b' },
};
export const NIGHT_AREA_COLORS = { fill: '#ef6c00', text: '#a84300' };

/** Why a place is missing on the map. */
export const MISSING_PLACES = {
  wien: { control: 'nicht öffentlich' },
  bangkok: { nogo: 'keine bekannt' },
  newyork: { nogo: 'keine bekannt' },
};

export const TRANSIT = {
  rail: { label: 'Bahn', color: '#5d4037' },
  subway: { label: 'U-Bahn', color: '#6a1b9a' },
  light_rail: { label: 'S- und Stadtbahn', color: '#ad1457' },
  tram: { label: 'Tram', color: '#c2410c' },
  ferry: { label: 'Fähre', color: '#0277bd' },
};

export const CONTACT_EMAIL = 'hello@codebrauer.com';
export const REPO_URL = 'https://github.com/CodeBrauer/manhunt-zonenplaner';
export const REPORT_URL =
  'https://www.reddit.com/r/manhuntmedia/comments/1ysmu5t/ich_hab_eine_karte_erstellt_mit_der_ihr_die/';

export const OWN_COLOR = '#e6007a';

const number = (digits) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits, minimumFractionDigits: digits });
const [whole, oneDigit] = [number(0), number(1)];
const roundTo = (value, step) => Math.round(value / step) * step;

const NATIVE_ENGLISH = 800;
const ENGLISH_LEVELS = [
  [600, 'sehr hoch'],
  [550, 'hoch'],
  [500, 'mittel'],
  [450, 'niedrig'],
  [0, 'sehr niedrig'],
];
const EARTH_TILT_DEG = 23.44;
const SUNRISE_ALTITUDE_DEG = -0.833;

function longestDayHours(latitude) {
  const [lat, tilt, altitude] = [Math.abs(latitude), EARTH_TILT_DEG, SUNRISE_ALTITUDE_DEG].map(
    (deg) => (deg * Math.PI) / 180,
  );
  const cosine =
    (Math.sin(altitude) - Math.sin(lat) * Math.sin(tilt)) / (Math.cos(lat) * Math.cos(tilt));
  return (Math.acos(Math.max(-1, Math.min(1, cosine))) * 24) / Math.PI;
}

const populationStep = (v) => (v >= 1e6 ? 1e5 : 1e3);

/**
 * All comparable values of a place. `better` says what the community likes for the game,
 * without it a value is neutral. `inPanel` values are shown next to the map. `step` is the rounding of the shown value.
 */
export const METRICS = [
  {
    key: 'areaKm2',
    label: 'Fläche',
    inPanel: true,
    step: 1,
    value: (r) => r.areaKm2,
    format: (v) => `${whole.format(v)} km²`,
  },
  {
    key: 'roadKm',
    label: 'Straßen',
    inPanel: true,
    step: 10,
    value: (r) => r.roadKm,
    format: (v) => `${whole.format(roundTo(v, 10))} km`,
  },
  {
    key: 'roadDensity',
    label: 'Straßendichte',
    better: 'high',
    step: 0.1,
    value: (r) => r.roadKm / r.areaKm2,
    format: (v) => `${oneDigit.format(v)} km/km²`,
  },
  {
    key: 'winding',
    label: 'Verwinkelung',
    inPanel: true,
    better: 'high',
    step: 1,
    value: (r) => r.winding * 100,
    format: (v) => `${whole.format(v)} %`,
  },
  {
    key: 'waterShare',
    label: 'Wasseranteil',
    inPanel: true,
    step: 0.1,
    value: (r) => (r.waterKm2 / r.areaKm2) * 100,
    format: (v) => `${oneDigit.format(v)} %`,
  },
  {
    key: 'greenShare',
    label: 'Grünanteil',
    inPanel: true,
    better: 'high',
    step: 0.1,
    value: (r) => (r.greenKm2 / r.areaKm2) * 100,
    format: (v) => `${oneDigit.format(v)} %`,
  },
  {
    key: 'population',
    label: 'Einwohner',
    inPanel: true,
    step: populationStep,
    value: (r) => r.population,
    format: (v) =>
      v >= 1e6
        ? `ca. ${oneDigit.format(v / 1e6)} Mio.`
        : `ca. ${whole.format(roundTo(v, populationStep(v)))}`,
  },
  {
    key: 'density',
    label: 'Einwohner je km²',
    better: 'high',
    step: 100,
    value: (r) => r.population / r.areaKm2,
    format: (v) => `ca. ${whole.format(roundTo(v, 100))}`,
  },
  {
    key: 'stations',
    label: 'Bahn- und U-Bahn-Stationen',
    inPanel: true,
    better: 'high',
    step: 1,
    value: (r) => r.stations,
    format: (v) => whole.format(v),
  },
  {
    key: 'heightRange',
    label: 'Höhenunterschied',
    inPanel: true,
    better: 'high',
    step: 1,
    value: (r) => r.heightRangeM,
    format: (v) => `${whole.format(v)} m`,
  },
  {
    key: 'slope',
    label: 'Mittlere Steigung',
    better: 'high',
    step: 0.1,
    value: (r) => r.slope * 100,
    format: (v) => `${oneDigit.format(v)} %`,
  },
  {
    key: 'longestDay',
    label: 'Längster Tag',
    better: 'high',
    step: 0.1,
    value: (r) => (r.latitude === undefined ? undefined : longestDayHours(r.latitude)),
    format: (v) => `${oneDigit.format(v)} h`,
  },
  {
    key: 'english',
    label: 'Englisch (Land)',
    better: 'high',
    step: 1,
    value: (r) => (r.english?.native ? NATIVE_ENGLISH : r.english?.score),
    format: (v) =>
      v === NATIVE_ENGLISH
        ? 'Landessprache'
        : `${ENGLISH_LEVELS.find(([minimum]) => v >= minimum)[1]} (${v})`,
  },
  {
    key: 'crime',
    label: 'Crime Index',
    better: 'low',
    step: 0.1,
    value: (r) => r.crime ?? undefined,
    format: (v) => oneDigit.format(v),
  },
];

/** Second value minus first value as text, or undefined if there is nothing to subtract. */
export function formatDifference({ key, step, format }, first, second) {
  if (!hasValue(first) || !hasValue(second)) return undefined;
  if (format(first) === format(second)) return 'gleich';
  if (key === 'english' && [first, second].includes(NATIVE_ENGLISH)) return undefined;
  const [a, b] = [first, second].map((value) =>
    roundTo(value, typeof step === 'function' ? step(value) : step),
  );
  const size = Math.abs(b - a);
  const text =
    key === 'english'
      ? `${whole.format(size)} Punkte`
      : format(size).replace('ca. ', '').replace(/%$/, '%-Punkte');
  return `${b > a ? '+' : '−'}${text}`;
}

export const hasValue = (value) => value !== undefined && !Number.isNaN(value);

export const GROUPS = {
  season: 'Bisherige Staffeln',
  top: 'Top-Favoriten',
  southEurope: 'Südeuropa',
  eastEurope: 'Osteuropa und Balkan',
  northWestEurope: 'Nord- und Westeuropa',
  islands: 'Inseln',
  eastAsia: 'Ostasien',
  southeastAsia: 'Südostasien',
  southAsia: 'Südasien',
  middleEast: 'Naher Osten und Zentralasien',
  africa: 'Afrika',
  northAmerica: 'Nordamerika',
  latinAmerica: 'Lateinamerika',
  oceania: 'Ozeanien',
  dach: 'DACH (laut Spielleitung ausgeschlossen)',
};

/** Community cities are measured in a circle as large as the average play area of the first four seasons. */
export const CIRCLE_KM2 = 550;

/** A city from cities.json as one flat record for METRICS. */
export const toRecord = ({ stats, english, crime, center }) => ({
  ...stats,
  english,
  crime,
  latitude: center[1],
});
