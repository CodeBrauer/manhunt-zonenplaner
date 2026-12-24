import { CITIES } from './config.js';

const PRECISION = 1e5;
const MAX_POLYGONS = 20;
const MAX_POINTS = 500;

const encodeRing = (ring) => {
  let previous = [0, 0];
  return ring
    .slice(0, -1)
    .map((point) => {
      const scaled = point.map((v) => Math.round(v * PRECISION));
      const delta = scaled.map((v, i) => (v - previous[i]).toString(36));
      previous = scaled;
      return delta.join('.');
    })
    .join('.');
};

const decodeRing = (text) => {
  const values = text.split('.').map((v) => parseInt(v, 36));
  if (
    values.length < 6 ||
    values.length % 2 ||
    values.length > MAX_POINTS * 2 ||
    values.some(Number.isNaN)
  )
    return undefined;
  const ring = [];
  let [x, y] = [0, 0];
  for (let i = 0; i < values.length; i += 2) {
    x += values[i];
    y += values[i + 1];
    ring.push([x / PRECISION, y / PRECISION]);
  }
  if (ring.some(([lon, lat]) => !isLonLat(lon, lat))) return undefined;
  return [...ring, ring[0]];
};

const isLonLat = (lon, lat) => Math.abs(lon) <= 180 && Math.abs(lat) <= 85;

/** The plan lives in the URL fragment, which browsers never send to the server. */
export function encodePlan({ overlay, polygons }) {
  const params = new URLSearchParams();
  if (overlay)
    params.set(
      'feld',
      [
        overlay.city,
        overlay.center[1].toFixed(5),
        overlay.center[0].toFixed(5),
        overlay.rotation,
      ].join(','),
    );
  if (polygons.length) params.set('zone', polygons.map(([outer]) => encodeRing(outer)).join('_'));
  return params.toString();
}

export function decodePlan(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const [city, ...numbers] = (params.get('feld') ?? '').split(',');
  const [lat, lon, rotation] = numbers.map(Number);
  const hasOverlay =
    Object.hasOwn(CITIES, city) &&
    numbers.length === 3 &&
    numbers.every((n) => n.trim() && Number.isFinite(Number(n))) &&
    isLonLat(lon, lat);
  const polygons = (params.get('zone') ?? '')
    .split('_')
    .filter(Boolean)
    .slice(0, MAX_POLYGONS)
    .map(decodeRing)
    .filter(Boolean);
  return {
    overlay: hasOverlay
      ? { city, center: [lon, lat], rotation: ((Math.round(rotation) % 360) + 360) % 360 }
      : undefined,
    polygons: polygons.map((ring) => [ring]),
  };
}
