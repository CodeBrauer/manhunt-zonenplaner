import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { areaKm2, isInside } from './geo.js';
import { elevationOf } from './elevation.js';
import { populationOf } from './population.js';
import { addCrossings, emptyLines, mergeSpans, overlapLength, toSpans } from './scanline.js';

export const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
export const MAX_AREA_KM2 = 2500;

const ZOOM = 14;
const EXTENT = 4096;
const WORLD = EXTENT * 2 ** ZOOM;
const EARTH_CIRCUMFERENCE_M = 40075016.686;
const SCAN_LINES = 512;
const PARALLEL_DOWNLOADS = 8;
const MAX_CACHED_TILES = 600;
const SAME_STATION_M = 500;

const ROAD_CLASSES = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']);
const GREEN_CLASSES = new Set(['wood', 'grass']);
const DIRECTION_BINS = 18;
const STATION_KINDS = new Set(['station', 'halt', 'subway']);
const TRANSIT_KINDS = {
  rail: 'rail',
  narrow_gauge: 'rail',
  subway: 'subway',
  tram: 'tram',
  light_rail: 'light_rail',
  monorail: 'light_rail',
  funicular: 'light_rail',
};

const toWorld = ([lon, lat]) => [
  ((lon + 180) / 360) * WORLD,
  ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * WORLD,
];
const toLonLat = (x, y) => [
  Number(((x / WORLD) * 360 - 180).toFixed(5)),
  Number(((Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / WORLD))) * 180) / Math.PI).toFixed(5)),
];

function transitKind({ class: roadClass, subclass, service }) {
  if (roadClass === 'ferry') return 'ferry';
  if ((roadClass !== 'rail' && roadClass !== 'transit') || service) return undefined;
  return TRANSIT_KINDS[subclass];
}

function eachFeature(tile, layerName, callback) {
  const layer = tile.layers[layerName];
  if (!layer) return;
  const scale = EXTENT / layer.extent;
  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i);
    callback(feature.properties, () =>
      feature.loadGeometry().map((part) => part.map((p) => [p.x * scale, p.y * scale])),
    );
  }
}

function parseTile(buffer) {
  const tile = new VectorTile(new PbfReader(new Uint8Array(buffer)));
  const parsed = { roads: [], water: [], green: [], transit: [], stations: [] };
  eachFeature(tile, 'transportation', (props, geometry) => {
    if (ROAD_CLASSES.has(props.class)) parsed.roads.push(...geometry());
    const kind = transitKind(props);
    if (kind) parsed.transit.push(...geometry().map((line) => ({ kind, line })));
  });
  eachFeature(tile, 'water', (props, geometry) => {
    if (props.class !== 'swimming_pool' && props.brunnel !== 'tunnel')
      parsed.water.push(geometry());
  });
  eachFeature(tile, 'landcover', (props, geometry) => {
    if (GREEN_CLASSES.has(props.class)) parsed.green.push(geometry());
  });
  eachFeature(tile, 'poi', (props, geometry) => {
    if (props.class === 'railway' && STATION_KINDS.has(props.subclass)) {
      parsed.stations.push({ name: props.name, point: geometry()[0][0] });
    }
  });
  return parsed;
}

/** Cut a segment to the tile, because tiles repeat features in a buffer around them. */
function cutToTile([x1, y1], [x2, y2]) {
  const [dx, dy] = [x2 - x1, y2 - y1];
  let [from, to] = [0, 1];
  for (const [p, q] of [
    [-dx, x1],
    [dx, EXTENT - x1],
    [-dy, y1],
    [dy, EXTENT - y1],
  ]) {
    if (p === 0) {
      if (q < 0) return undefined;
    } else if (p < 0) from = Math.max(from, q / p);
    else to = Math.min(to, q / p);
  }
  return from < to ? [from, to] : undefined;
}

/** Call onPart(start, end) for every piece of the line that is inside both the tile and the area. */
function clipLine(line, area, onPart) {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const range = cutToTile(a, b);
    if (!range) continue;
    const at = (t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    if (!area.edges.length) {
      if (area.containsCenter) onPart(at(range[0]), at(range[1]));
      continue;
    }
    const cuts = [...range];
    for (const [c, d] of area.edges) {
      const determinant = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
      if (!determinant) continue;
      const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / determinant;
      const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / determinant;
      if (t > range[0] && t < range[1] && u >= 0 && u <= 1) cuts.push(t);
    }
    cuts.sort((x, y) => x - y);
    for (let k = 1; k < cuts.length; k++) {
      if (isInside(at((cuts[k - 1] + cuts[k]) / 2), area.rings))
        onPart(at(cuts[k - 1]), at(cuts[k]));
    }
  }
}

/** The part of the area that matters for one tile, in tile coordinates. */
function areaInTile(worldRings, x, y) {
  const rings = worldRings.map((ring) => ring.map((p) => [p[0] - x * EXTENT, p[1] - y * EXTENT]));
  const edges = [];
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++)
      if (cutToTile(ring[i - 1], ring[i])) edges.push([ring[i - 1], ring[i]]);
  }
  return { rings, edges, containsCenter: isInside([EXTENT / 2, EXTENT / 2], rings) };
}

function tilesFor(worldRings) {
  const points = worldRings.flat();
  const range = (axis) => {
    const values = points.map((p) => p[axis] / EXTENT);
    return [Math.floor(Math.min(...values)), Math.floor(Math.max(...values))];
  };
  const [[minX, maxX], [minY, maxY]] = [range(0), range(1)];
  const tiles = [];
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      const area = areaInTile(worldRings, x, y);
      if (area.edges.length || area.containsCenter) tiles.push({ x, y, area });
    }
  }
  return tiles;
}

/** Size of the polygons inside the area, in square tile units. Overlapping polygons count once. */
function coveredUnits(polygons, area) {
  if (!polygons.length) return 0;
  const step = EXTENT / SCAN_LINES;
  const areaLines = emptyLines(SCAN_LINES);
  addCrossings(area.rings, areaLines, step);
  const spans = emptyLines(SCAN_LINES);
  for (const rings of polygons) {
    const lines = emptyLines(SCAN_LINES);
    addCrossings(rings, lines, step);
    lines.forEach((crossings, i) => spans[i].push(...toSpans(crossings, EXTENT)));
  }
  return spans.reduce(
    (sum, items, i) =>
      items.length
        ? sum + overlapLength(mergeSpans(items), toSpans(areaLines[i], EXTENT)) * step
        : sum,
    0,
  );
}

/**
 * How evenly street directions are spread, 0 for a perfect grid, 1 for no preferred direction.
 * Follows the orientation order of Geoff Boeing (2019, doi:10.1007/s41109-019-0189-1),
 * but measured per tile, so that several grids next to each other still count as grids.
 */
function windingOf(directions) {
  const total = directions.reduce((a, b) => a + b, 0);
  if (!total) return 0;
  const entropy = -directions.reduce(
    (sum, length) => (length ? sum + (length / total) * Math.log(length / total) : sum),
    0,
  );
  const [grid, even] = [Math.log(2), Math.log(DIRECTION_BINS)];
  return Math.max(0, (entropy - grid) / (even - grid)) ** 2;
}

function directionBin([x1, y1], [x2, y2]) {
  const turn = Math.atan2(y2 - y1, x2 - x1) / Math.PI + 1 + 0.5 / DIRECTION_BINS;
  return Math.floor((turn % 1) * DIRECTION_BINS);
}

function measureTile({ x, y, area }, { roads, water, green, transit, stations }) {
  const latitude = toLonLat(x * EXTENT, (y + 0.5) * EXTENT)[1];
  const metersPerUnit = (EARTH_CIRCUMFERENCE_M * Math.cos((latitude * Math.PI) / 180)) / WORLD;
  const directions = Array(DIRECTION_BINS).fill(0);
  const result = {
    roadM: 0,
    waterM2: coveredUnits(water, area) * metersPerUnit ** 2,
    greenM2: coveredUnits(green, area) * metersPerUnit ** 2,
    transit: [],
    stations: [],
  };

  for (const line of roads) {
    clipLine(line, area, (a, b) => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) * metersPerUnit;
      result.roadM += length;
      directions[directionBin(a, b)] += length;
    });
  }
  result.winding = windingOf(directions);

  const lonLat = (p) => toLonLat(p[0] + x * EXTENT, p[1] + y * EXTENT);
  for (const { kind, line } of transit) {
    let part;
    clipLine(line, area, (a, b) => {
      if (part && part.end[0] === a[0] && part.end[1] === a[1]) part.line.push(lonLat(b));
      else {
        part = { line: [lonLat(a), lonLat(b)] };
        result.transit.push({ kind, line: part.line });
      }
      part.end = b;
    });
  }
  for (const { name, point } of stations) {
    const inTile = point.every((value) => value >= 0 && value < EXTENT);
    if (inTile && isInside(point, area.rings)) {
      result.stations.push({
        name,
        lonLat: lonLat(point),
        meters: point.map((v, i) => (v + [x, y][i] * EXTENT) * metersPerUnit),
      });
    }
  }
  return result;
}

/** OSM often has one node per line or platform, so equal names close together are one station. */
function uniqueStations(stations) {
  const unique = [];
  for (const station of stations) {
    const known =
      station.name &&
      unique.some(
        (other) =>
          other.name === station.name &&
          Math.hypot(other.meters[0] - station.meters[0], other.meters[1] - station.meters[1]) <
            SAME_STATION_M,
      );
    if (!known) unique.push(station);
  }
  return unique;
}

function transitGeoJson(lines, stations) {
  const byKind = Map.groupBy(lines, ({ kind }) => kind);
  return {
    type: 'FeatureCollection',
    features: [
      ...[...byKind].map(([kind, items]) => ({
        type: 'Feature',
        properties: { kind },
        geometry: { type: 'MultiLineString', coordinates: items.map(({ line }) => line) },
      })),
      ...stations.map(({ name, lonLat }) => ({
        type: 'Feature',
        properties: { kind: 'station', name: name ?? '' },
        geometry: { type: 'Point', coordinates: lonLat },
      })),
    ],
  };
}

const tileCache = new Map();

async function loadTile(url, signal) {
  if (tileCache.has(url)) return tileCache.get(url);
  const response = await fetch(url, { signal });
  if (!response.ok && response.status !== 404)
    throw new Error(`Tile request failed with ${response.status}: ${url}`);
  const buffer = response.ok ? await response.arrayBuffer() : new ArrayBuffer(0);
  const parsed = parseTile(buffer);
  tileCache.set(url, parsed);
  if (tileCache.size > MAX_CACHED_TILES) tileCache.delete(tileCache.keys().next().value);
  return parsed;
}

/** Measure an area (GeoJSON MultiPolygon coordinates without overlaps). */
export async function computeStats(
  multiPolygon,
  { loadPopulationBytes, decodeImage, onProgress = () => {}, signal },
) {
  const area = areaKm2(multiPolygon);
  if (area > MAX_AREA_KM2)
    throw new RangeError(`Area of ${Math.round(area)} km² exceeds ${MAX_AREA_KM2} km²`);
  const population = populationOf(multiPolygon, loadPopulationBytes);
  const elevation = elevationOf(multiPolygon, { decodeImage, signal });
  for (const pending of [population, elevation]) pending.catch(() => {});

  const tileJson = await fetch(TILEJSON_URL, { signal });
  if (!tileJson.ok) throw new Error(`TileJSON request failed with ${tileJson.status}`);
  const template = (await tileJson.json()).tiles[0];
  const tiles = tilesFor(multiPolygon.flat().map((ring) => ring.map(toWorld)));
  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: PARALLEL_DOWNLOADS }, async () => {
      while (next < tiles.length) {
        const index = next++;
        const tile = tiles[index];
        const url = template.replace('{z}', ZOOM).replace('{x}', tile.x).replace('{y}', tile.y);
        results[index] = measureTile(tile, await loadTile(url, signal));
        onProgress(results.filter(Boolean).length / tiles.length);
      }
    }),
  );

  const sum = (key) => results.reduce((total, result) => total + result[key], 0);
  const stations = uniqueStations(results.flatMap((r) => r.stations));
  return {
    stats: {
      areaKm2: area,
      roadKm: sum('roadM') / 1000,
      waterKm2: sum('waterM2') / 1e6,
      greenKm2: sum('greenM2') / 1e6,
      winding: results.reduce((total, r) => total + r.winding * r.roadM, 0) / (sum('roadM') || 1),
      population: await population,
      stations: stations.length,
      ...(await elevation),
    },
    transit: transitGeoJson(
      results.flatMap((r) => r.transit),
      stations,
    ),
  };
}
