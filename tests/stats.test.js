import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { box, encodeTile } from './helpers.js';

const TILE = 4096;
const TILES_PER_SIDE = 2 ** 14;
// Tile coordinates next to the equator, where a tile is about 2.446 km wide.
const [TILE_X, TILE_Y] = [9000, 8191];
const TILE_KM = 40075.016686 / TILES_PER_SIDE;

const lonLat = ([x, y]) => [
  ((TILE_X + x / TILE) / TILES_PER_SIDE) * 360 - 180,
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * (TILE_Y + y / TILE)) / TILES_PER_SIDE))) * 180) /
    Math.PI,
];
/** A rectangle in the coordinates of the test tile as a ring in degrees. */
const area = (...corners) => box(...corners).map(lonLat);

const road = (...line) => ({ type: 'line', parts: [line], properties: { class: 'minor' } });
const polygon = (kind, ...rings) => ({
  type: 'polygon',
  parts: rings,
  properties: { class: kind },
});
const station = (name, point) => ({
  type: 'point',
  parts: [[point]],
  properties: { class: 'railway', subclass: 'station', name },
});

const PEOPLE_PER_CELL = 100;
const [TILE_DEG, CELLS_PER_DEG] = [2, 120];
const population = gzipSync(
  new Uint8Array(new Uint32Array((TILE_DEG * CELLS_PER_DEG) ** 2).fill(PEOPLE_PER_CELL).buffer),
);

let tiles;
let computeStats;
let fetchMock;

/** Every value is the same height: red * 256 - 32768 meters. */
const flatImage = async () => new Uint8Array(256 * 256 * 4).fill(129);
const loadPopulationBytes = async (name) => {
  if (name !== 'index.json') return population;
  const index = {
    tileDeg: TILE_DEG,
    cellsPerDeg: CELLS_PER_DEG,
    valueScale: 1,
    tiles: ['16_0', '18_0'],
  };
  return new TextEncoder().encode(JSON.stringify(index));
};
const measure = (multiPolygon, options) =>
  computeStats(multiPolygon, { loadPopulationBytes, decodeImage: flatImage, ...options });

beforeEach(async () => {
  tiles = {};
  fetchMock = vi.fn(async (url) => {
    if (url.endsWith('/planet'))
      return Response.json({ tiles: ['https://tiles.test/{z}/{x}/{y}'] });
    if (url.endsWith('.png')) return new Response(new Uint8Array(1));
    const content = tiles[url.replace('https://tiles.test/14/', '')];
    if (content instanceof Response) return content;
    return content ? new Response(encodeTile(content)) : new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  // The modules cache tiles, so every test starts with fresh ones.
  vi.resetModules();
  ({ computeStats } = await import('../src/stats.js'));
});

afterEach(() => vi.unstubAllGlobals());

const HERE = `${TILE_X}/${TILE_Y}`;
const LEFT_HALF = area(0, 0, TILE / 2, TILE);

describe('computeStats', () => {
  it('counts only the part of a road inside the area', async () => {
    tiles[HERE] = { transportation: [road([-64, 2000], [TILE + 64, 2000])] };
    const { stats } = await measure([[LEFT_HALF]]);
    expect(stats.roadKm).toBeCloseTo(TILE_KM / 2, 3);
  });

  it('leaves out holes', async () => {
    tiles[HERE] = {
      transportation: [road([0, 1000], [2048, 1000])],
      water: [polygon('lake', box(0, 0, TILE, TILE))],
    };
    const { stats } = await measure([[LEFT_HALF, area(512, 512, 1536, 1536)]]);
    expect(stats.roadKm).toBeCloseTo(TILE_KM / 4, 3);
    expect(stats.waterKm2 / stats.areaKm2).toBeCloseTo(1, 2);
  });

  it('counts overlapping water and green areas once', async () => {
    const [first, second] = [box(0, 0, 1024, TILE), box(512, 0, 1536, TILE)];
    tiles[HERE] = {
      water: [
        polygon('lake', first),
        polygon('river', second),
        polygon('swimming_pool', box(1536, 0, 2048, TILE)),
      ],
      landcover: [
        polygon('grass', first),
        polygon('wood', second),
        polygon('farmland', box(0, 0, TILE, TILE)),
      ],
    };
    const { stats } = await measure([[LEFT_HALF]]);
    expect(stats.waterKm2 / stats.areaKm2).toBeCloseTo(0.75, 2);
    expect(stats.greenKm2 / stats.areaKm2).toBeCloseTo(0.75, 2);
  });

  it('counts a road in the buffer of two tiles once', async () => {
    const left = { transportation: [road([2048, 100], [TILE + 64, 100])] };
    const right = { transportation: [road([-64, 100], [2048, 100])] };
    tiles[HERE] = left;
    tiles[`${TILE_X + 1}/${TILE_Y}`] = right;
    const { stats } = await measure([[area(0, 0, 2 * TILE, TILE)]]);
    expect(stats.roadKm).toBeCloseTo(TILE_KM, 3);
  });

  it('merges stations with the same name and ignores those outside', async () => {
    tiles[HERE] = {
      poi: [
        station('Center', [100, 100]),
        station('Center', [140, 100]),
        station('Harbor', [100, 200]),
        station('Outside', [3000, 100]),
      ],
    };
    const { stats, transit } = await measure([[LEFT_HALF]]);
    expect(stats.stations).toBe(2);
    expect(transit.features.map(({ properties }) => properties.name)).toEqual(['Center', 'Harbor']);
  });

  it('knows a grid from winding streets', async () => {
    tiles[HERE] = {
      transportation: [road([100, 100], [1100, 100]), road([100, 100], [100, 1100])],
    };
    expect((await measure([[LEFT_HALF]])).stats.winding).toBeCloseTo(0, 6);
  });

  it.each([
    ['missing', undefined],
    ['empty', {}],
  ])('returns zeros for %s tiles', async (_, content) => {
    tiles[HERE] = content;
    const { stats, transit } = await measure([[LEFT_HALF]]);
    expect(stats).toMatchObject({ roadKm: 0, waterKm2: 0, greenKm2: 0, winding: 0, stations: 0 });
    expect(transit.features).toEqual([]);
  });

  it('estimates population and height', async () => {
    const { stats } = await measure([[LEFT_HALF]]);
    const cells = (TILE_KM / 2 / 111.195) * CELLS_PER_DEG * ((TILE_KM / 111.195) * CELLS_PER_DEG);
    expect(stats.population / (cells * PEOPLE_PER_CELL)).toBeCloseTo(1, 1);
    expect(stats).toMatchObject({ heightRangeM: 0, slope: 0 });
  });

  it('reports progress up to 1', async () => {
    const onProgress = vi.fn();
    await measure([[area(0, 0, 3 * TILE, TILE)]], { onProgress });
    const values = onProgress.mock.calls.flat();
    expect(values).toEqual(values.toSorted((a, b) => a - b));
    expect(values.at(-1)).toBe(1);
  });

  it('fails when the tile server fails', async () => {
    tiles[HERE] = new Response(null, { status: 503 });
    await expect(measure([[LEFT_HALF]])).rejects.toThrow('503');
  });

  it('rejects huge areas before loading anything', async () => {
    await expect(measure([[box(0, 0, 1, 1)]])).rejects.toThrow(RangeError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
