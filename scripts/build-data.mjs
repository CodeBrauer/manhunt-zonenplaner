// Measures the seasons and the community cities with the same code the browser uses.
// Reads scripts/cities.json, writes public/data/cities.json and the transit files of the seasons.
// Cities that are already measured are kept, so an interrupted run can go on. Use --force to measure all again.
import { readFile, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { CIRCLE_KM2 } from '../src/config.js';
import { circle, unionPolygons } from '../src/geo.js';
import { computeStats } from '../src/stats.js';

const DATA = new URL('../public/data/', import.meta.url);
const POPULATION = new URL('../public/pop/', import.meta.url);
const TARGET = new URL('cities.json', DATA);

const readJson = async (url) => JSON.parse(await readFile(url));
const { cities } = await readJson(new URL('cities.json', import.meta.url));
const zones = Map.groupBy(
  (await readJson(new URL('zones.geojson', DATA))).features,
  (f) => f.properties.city,
);
const previous = process.argv.includes('--force') ? [] : await readJson(TARGET).catch(() => []);

const result = [];
for (const city of cities) {
  const known = previous.find(
    ({ id, center }) => id === city.id && center.join() === city.center.join(),
  );
  let stats = known?.stats;
  if (!stats) {
    const isSeason = city.group === 'season';
    const area = isSeason
      ? unionPolygons(zones.get(city.id).map((f) => f.geometry.coordinates))
      : [circle(city.center, CIRCLE_KM2)];
    const measured = await computeStats(area, {
      loadPopulationBytes: (name) => readFile(new URL(name, POPULATION)),
      decodeImage: async (buffer) => PNG.sync.read(Buffer.from(buffer)).data,
    });
    stats = Object.fromEntries(
      Object.entries(measured.stats).map(([key, value]) => [key, Number(value.toFixed(4))]),
    );
    if (isSeason)
      await writeFile(
        new URL(`transit-${city.id}.geojson`, DATA),
        JSON.stringify(measured.transit),
      );
    console.log(city.id, JSON.stringify(stats));
  }
  result.push({ ...city, stats });
  const untouched = previous.filter(({ id }) => !result.some((done) => done.id === id));
  await writeFile(TARGET, `${JSON.stringify([...result, ...untouched], null, 1)}\n`);
}
await writeFile(TARGET, `${JSON.stringify(result, null, 1)}\n`);
console.log(`${result.length} cities`);
