import { boundsOf } from './geo.js';
import { addCrossings, emptyLines, overlapLength, toSpans } from './scanline.js';

const LINES_PER_CELL = 8;

async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

let indexPromise;

/**
 * People living inside the area. Grid cells on the border count with the share that lies inside.
 * loadBytes(name) returns the content of a file in the population folder.
 */
export async function populationOf(multiPolygon, loadBytes) {
  indexPromise ??= loadBytes('index.json').then((bytes) => {
    const index = JSON.parse(new TextDecoder().decode(bytes));
    return { ...index, tiles: new Set(index.tiles) };
  });
  indexPromise.catch(() => {
    indexPromise = undefined;
  });
  const { tileDeg, cellsPerDeg, valueScale, tiles } = await indexPromise;
  const size = tileDeg * cellsPerDeg;
  const [[west, south], [east, north]] = boundsOf(multiPolygon);
  const names = [];
  for (let lon = Math.floor(west / tileDeg) * tileDeg; lon < east; lon += tileDeg) {
    for (let lat = Math.floor(south / tileDeg) * tileDeg; lat < north; lat += tileDeg) {
      if (tiles.has(`${lon}_${lat}`)) names.push([lon, lat]);
    }
  }
  const sums = await Promise.all(
    names.map(async ([lon, lat]) => {
      const cells = new Uint32Array(await gunzip(await loadBytes(`${lon}_${lat}.bin`)));
      const rings = multiPolygon
        .flat()
        .map((ring) =>
          ring.map(([x, y]) => [(x - lon) * cellsPerDeg, (lat + tileDeg - y) * cellsPerDeg]),
        );
      const lines = emptyLines(size * LINES_PER_CELL);
      addCrossings(rings, lines, 1 / LINES_PER_CELL);
      let sum = 0;
      lines.forEach((crossings, line) => {
        const spans = toSpans(crossings, size);
        const row = Math.floor(line / LINES_PER_CELL) * size;
        for (const span of spans) {
          for (let column = Math.floor(span[0]); column < span[1]; column++) {
            sum += cells[row + column] * overlapLength([span], [[column, column + 1]]);
          }
        }
      });
      return sum / LINES_PER_CELL / valueScale;
    }),
  );
  return sums.reduce((a, b) => a + b, 0);
}
