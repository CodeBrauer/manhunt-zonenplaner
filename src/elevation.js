import { addCrossings, emptyLines, toSpans } from './scanline.js';

const TILE_URL = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png';
const ZOOM = 11;
const TILE_SIZE = 256;
const WORLD = TILE_SIZE * 2 ** ZOOM;
const EARTH_CIRCUMFERENCE_M = 40075016.686;
const [LOW_SHARE, HIGH_SHARE] = [0.05, 0.95];

const tileCache = new Map();

/** decodeImage(buffer) returns the RGBA bytes of a PNG file. */
async function loadHeights(x, y, { decodeImage, signal }) {
  const url = TILE_URL.replace('{z}', ZOOM).replace('{x}', x).replace('{y}', y);
  if (tileCache.has(url)) return tileCache.get(url);
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Elevation request failed with ${response.status}: ${url}`);
  const rgba = await decodeImage(await response.arrayBuffer());
  const heights = new Float32Array(TILE_SIZE ** 2);
  // The tiles contain the sea floor, so everything below sea level counts as 0.
  for (let i = 0; i < heights.length; i++)
    heights[i] = Math.max(0, rgba[i * 4] * 256 + rgba[i * 4 + 1] + rgba[i * 4 + 2] / 256 - 32768);
  tileCache.set(url, heights);
  return heights;
}

/** Height range that holds the middle 90 % of the area, and the mean slope of the land. */
export async function elevationOf(multiPolygon, options) {
  const rings = multiPolygon
    .flat()
    .map((ring) =>
      ring.map(([lon, lat]) => [
        ((lon + 180) / 360) * WORLD,
        ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * WORLD,
      ]),
    );
  const range = (axis) => {
    const values = rings.flat().map((p) => p[axis]);
    return [Math.floor(Math.min(...values)) - 1, Math.floor(Math.max(...values)) + 1];
  };
  const [[left, right], [top, bottom]] = [range(0), range(1)];
  const tileOf = (pixel) => Math.floor(pixel / TILE_SIZE);
  const tiles = new Map();
  const loading = [];
  for (let x = tileOf(left); x <= tileOf(right); x++) {
    for (let y = tileOf(top); y <= tileOf(bottom); y++) {
      loading.push(loadHeights(x, y, options).then((heights) => tiles.set(`${x}/${y}`, heights)));
    }
  }
  await Promise.all(loading);
  const heightAt = (x, y) =>
    tiles.get(`${tileOf(x)}/${tileOf(y)}`)[(y % TILE_SIZE) * TILE_SIZE + (x % TILE_SIZE)];

  const lines = emptyLines(bottom - top);
  addCrossings(rings, lines, 1, left, top);
  const heights = [];
  let [slopeSum, landPixels] = [0, 0];
  lines.forEach((crossings, line) => {
    const y = top + line;
    const latitude = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / WORLD)));
    const pixelM = (EARTH_CIRCUMFERENCE_M * Math.cos(latitude)) / WORLD;
    for (const [start, end] of toSpans(crossings, right - left)) {
      for (let x = left + Math.ceil(start - 0.5); x + 0.5 < left + end; x++) {
        const height = heightAt(x, y);
        heights.push(height);
        if (height <= 0) continue;
        landPixels++;
        slopeSum +=
          Math.hypot(
            heightAt(x + 1, y) - heightAt(x - 1, y),
            heightAt(x, y + 1) - heightAt(x, y - 1),
          ) /
          (2 * pixelM);
      }
    }
  });
  const sorted = Float32Array.from(heights).sort();
  const at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0;
  return {
    heightRangeM: at(HIGH_SHARE) - at(LOW_SHARE),
    slope: landPixels ? slopeSum / landPixels : 0,
  };
}
