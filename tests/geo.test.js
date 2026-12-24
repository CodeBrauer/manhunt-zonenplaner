import { describe, expect, it } from 'vitest';
import {
  areaKm2,
  boundsCenter,
  boundsOf,
  circle,
  isInside,
  labelPoint,
  moveRing,
  unionPolygons,
} from '../src/geo.js';
import { box } from './helpers.js';

const ONE_DEGREE_AT_EQUATOR_KM2 = 12363.7;

describe('areaKm2', () => {
  it('measures on the globe, not on the map', () => {
    expect(areaKm2([[box(0, 0, 1, 1)]])).toBeCloseTo(ONE_DEGREE_AT_EQUATOR_KM2, 0);
    const [south, north] = [areaKm2([[box(0, 0, 1, 1)]]), areaKm2([[box(0, 60, 1, 61)]])];
    expect(north / south).toBeCloseTo(0.4924, 3);
  });

  it('does not depend on the direction of the ring', () => {
    const ring = box(16, 48, 17, 49);
    expect(areaKm2([[ring.toReversed()]])).toBeCloseTo(areaKm2([[ring]]), 6);
  });

  it('subtracts holes', () => {
    const [outer, hole] = [box(0, 0, 1, 1), box(0.25, 0.25, 0.5, 0.5)];
    expect(areaKm2([[outer, hole]])).toBeCloseTo(areaKm2([[outer]]) - areaKm2([[hole]]), 6);
  });

  it('is 0 without polygons', () => {
    expect(areaKm2([])).toBe(0);
  });
});

describe('unionPolygons', () => {
  it('counts overlaps once', () => {
    const union = unionPolygons([[box(0, 0, 2, 1)], [box(1, 0, 3, 1)]]);
    expect(union).toHaveLength(1);
    expect(areaKm2(union)).toBeCloseTo(areaKm2([[box(0, 0, 3, 1)]]), 6);
  });

  it('keeps separate polygons and holes', () => {
    const union = unionPolygons([[box(0, 0, 1, 1), box(0.4, 0.4, 0.6, 0.6)], [box(5, 0, 6, 1)]]);
    expect(union.map((rings) => rings.length).toSorted()).toEqual([1, 2]);
  });

  it('is empty without polygons', () => {
    expect(unionPolygons([])).toEqual([]);
  });
});

describe('moveRing', () => {
  const bangkok = [100.5, 13.75];
  const berlin = [13.4, 52.52];
  const field = box(100.4, 13.65, 100.6, 13.85);

  it('keeps the true size on another latitude', () => {
    const moved = moveRing(field, bangkok, berlin, 0);
    expect(areaKm2([[moved]]) / areaKm2([[field]])).toBeCloseTo(1, 3);
    const [[west], [east]] = boundsOf([[moved]]);
    expect(east - west).toBeGreaterThan(0.3);
  });

  it('returns to the start after moving back', () => {
    const back = moveRing(moveRing(field, bangkok, berlin, 90), berlin, bangkok, -90);
    back.flat().forEach((value, i) => expect(value).toBeCloseTo(field.flat()[i], 6));
  });

  it('turns clockwise', () => {
    const [[lon, lat]] = moveRing([[0, 1]], [0, 0], [0, 0], 90);
    expect(lon).toBeCloseTo(1, 6);
    expect(lat).toBeCloseTo(0, 6);
  });
});

describe('circle', () => {
  it.each([0, 48.2, -36.8])('has nearly the requested size at latitude %d', (latitude) => {
    const area = areaKm2([circle([10, latitude], 550)]);
    expect(area / 550).toBeGreaterThan(0.99);
    expect(area / 550).toBeLessThan(1.001);
  });
});

describe('isInside and labelPoint', () => {
  const withHole = [box(0, 0, 10, 10), box(3, 3, 7, 7)];

  it('treats a hole as outside', () => {
    expect(isInside([1, 1], withHole)).toBe(true);
    expect(isInside([5, 5], withHole)).toBe(false);
    expect(isInside([11, 5], withHole)).toBe(false);
  });

  it('puts the label inside the shape, even if the centre is not', () => {
    const uShape = [
      [0, 0],
      [9, 0],
      [9, 9],
      [6, 9],
      [6, 3],
      [3, 3],
      [3, 9],
      [0, 9],
      [0, 0],
    ];
    expect(isInside(boundsCenter([[uShape]]), [uShape])).toBe(false);
    for (const rings of [[uShape], withHole]) expect(isInside(labelPoint(rings), rings)).toBe(true);
  });
});
