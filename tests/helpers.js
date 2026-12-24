import { PbfWriter } from 'pbf';

/** A closed ring around a rectangle. */
export const box = (west, south, east, north) => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
  [west, south],
];

const EXTENT = 4096;
const GEOMETRY_TYPES = { point: 1, line: 2, polygon: 3 };
const [MOVE_TO, LINE_TO, CLOSE_PATH] = [1, 2, 7];

const command = (id, count) => (count << 3) | id;
const zigzag = (value) => (value << 1) ^ (value >> 31);

function encodeGeometry(type, parts) {
  const values = [];
  let [x, y] = [0, 0];
  const push = ([nextX, nextY]) => {
    values.push(zigzag(nextX - x), zigzag(nextY - y));
    [x, y] = [nextX, nextY];
  };
  for (const part of parts) {
    const points = type === 'polygon' ? part.slice(0, -1) : part;
    values.push(command(MOVE_TO, 1));
    push(points[0]);
    if (points.length > 1) values.push(command(LINE_TO, points.length - 1));
    points.slice(1).forEach(push);
    if (type === 'polygon') values.push(command(CLOSE_PATH, 1));
  }
  return values;
}

function writeLayer({ name, features }, pbf) {
  const [keys, values] = [[], []];
  const indexIn = (list, item) => (list.includes(item) ? list.indexOf(item) : list.push(item) - 1);
  pbf.writeVarintField(15, 2);
  pbf.writeStringField(1, name);
  for (const { type, parts, properties } of features) {
    const tags = Object.entries(properties).flatMap(([key, value]) => [
      indexIn(keys, key),
      indexIn(values, value),
    ]);
    pbf.writeMessage(
      2,
      (_, feature) => {
        feature.writePackedVarint(2, tags);
        feature.writeVarintField(3, GEOMETRY_TYPES[type]);
        feature.writePackedVarint(4, encodeGeometry(type, parts));
      },
      undefined,
    );
  }
  for (const key of keys) pbf.writeStringField(3, key);
  for (const value of values)
    pbf.writeMessage(4, (text, item) => item.writeStringField(1, text), value);
  pbf.writeVarintField(5, EXTENT);
}

/** Encodes a vector tile. Layers map a name to features of { type, parts, properties }. */
export function encodeTile(layers) {
  const pbf = new PbfWriter();
  for (const [name, features] of Object.entries(layers))
    pbf.writeMessage(3, writeLayer, { name, features });
  return pbf.finish();
}
