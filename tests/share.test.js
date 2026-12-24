import { describe, expect, it } from 'vitest';
import { decodePlan, encodePlan } from '../src/share.js';
import { box } from './helpers.js';

const EMPTY = { overlay: undefined, polygons: [] };
const zone = (ring) => encodePlan({ polygons: [[ring]] });

describe('encodePlan and decodePlan', () => {
  it('restores a plan', () => {
    const plan = {
      overlay: { city: 'wien', center: [28.97953, 41.01513], rotation: 45 },
      polygons: [[box(16.3, 48.1, 16.5, 48.3)], [box(-74.1, -40.8, -73.9, -40.6)]],
    };
    expect(decodePlan(`#${encodePlan(plan)}`)).toEqual(plan);
  });

  it('is empty for an empty plan', () => {
    expect(encodePlan({ polygons: [] })).toBe('');
    expect(decodePlan('')).toEqual(EMPTY);
  });

  it('shares only the outline of a polygon with a hole', () => {
    const outer = box(0, 0, 1, 1);
    const link = encodePlan({ polygons: [[outer, box(0.2, 0.2, 0.4, 0.4)]] });
    expect(decodePlan(link).polygons).toEqual([[outer]]);
  });

  it('brings the rotation into the range of the slider', () => {
    const rotationOf = (value) => decodePlan(`#feld=wien,48,16,${value}`).overlay.rotation;
    expect([rotationOf(-90), rotationOf(725), rotationOf(12.4)]).toEqual([270, 5, 12]);
  });
});

describe('decodePlan with broken links', () => {
  it.each([
    ['nothing useful', '#hello'],
    ['an unknown city', '#feld=atlantis,48,16,0'],
    ['a name from the object prototype', '#feld=constructor,48,16,0'],
    ['a missing number', '#feld=wien,48,16'],
    ['empty numbers', '#feld=wien,,,'],
    ['blank numbers', '#feld=wien,%20,%20,%20'],
    ['text instead of a number', '#feld=wien,48,16,abc'],
    ['an infinite number', '#feld=wien,48,16,Infinity'],
    ['a place outside the map', '#feld=wien,91,16,0'],
    ['a zone without points', '#zone='],
    ['a zone with too few points', '#zone=1.1.2.2'],
    ['a cut off zone', '#zone=1.1.2.2.3.3.4'],
    ['a zone with other characters', '#zone=!.1.2.2.3.3'],
    ['a zone outside the map', '#zone=zzzzzz.1.2.2.3.3'],
  ])('ignores %s', (_, hash) => {
    expect(decodePlan(hash)).toEqual(EMPTY);
  });

  it('keeps the valid part', () => {
    const ring = box(16.3, 48.1, 16.5, 48.3);
    expect(decodePlan(`#feld=atlantis,1,1,0&${zone(ring)}_1.1`)).toEqual({
      ...EMPTY,
      polygons: [[ring]],
    });
  });

  it('limits the number of polygons and corners', () => {
    const small = zone(box(0, 0, 1, 1)).replace('zone=', '');
    expect(decodePlan(`#zone=${Array(50).fill(small).join('_')}`).polygons).toHaveLength(20);
    expect(decodePlan(`#zone=${Array(1002).fill('1').join('.')}`)).toEqual(EMPTY);
  });
});
