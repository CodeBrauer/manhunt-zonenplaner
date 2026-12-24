import polygonClipping from 'polygon-clipping';

const EARTH_RADIUS_M = 6371008.8;
const RAD = Math.PI / 180;

/** Merge polygons (arrays of rings) into one MultiPolygon without overlaps. */
export function unionPolygons(polygons) {
  return polygons.length ? polygonClipping.union(...polygons.map((rings) => [rings])) : [];
}

function ringAreaM2(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [lon1, lat1] = ring[i];
    const [lon2, lat2] = ring[i + 1];
    sum += (lon2 - lon1) * RAD * (2 + Math.sin(lat1 * RAD) + Math.sin(lat2 * RAD));
  }
  return Math.abs((sum * EARTH_RADIUS_M ** 2) / 2);
}

export function areaKm2(multiPolygon) {
  const m2 = multiPolygon.reduce(
    (total, [outer, ...holes]) =>
      total + ringAreaM2(outer) - holes.reduce((sum, hole) => sum + ringAreaM2(hole), 0),
    0,
  );
  return m2 / 1e6;
}

export function boundsOf(polygons) {
  const points = polygons.flat(2);
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ];
}

export function boundsCenter(polygons) {
  const [[west, south], [east, north]] = boundsOf(polygons);
  return [(west + east) / 2, (south + north) / 2];
}

/** Move and rotate a ring on the globe. Distances from the centre stay true, unlike on a Mercator map. */
export function moveRing(ring, from, to, rotationDeg) {
  const [lon0, lat0] = [from[0] * RAD, from[1] * RAD];
  const [lon1, lat1] = [to[0] * RAD, to[1] * RAD];
  return ring.map(([lonDeg, latDeg]) => {
    const [lon, lat] = [lonDeg * RAD, latDeg * RAD];
    const dLon = lon - lon0;
    const haversine =
      Math.sin((lat - lat0) / 2) ** 2 + Math.cos(lat0) * Math.cos(lat) * Math.sin(dLon / 2) ** 2;
    const distance = 2 * Math.asin(Math.sqrt(haversine));
    const bearing =
      rotationDeg * RAD +
      Math.atan2(
        Math.sin(dLon) * Math.cos(lat),
        Math.cos(lat0) * Math.sin(lat) - Math.sin(lat0) * Math.cos(lat) * Math.cos(dLon),
      );
    const newLat = Math.asin(
      Math.sin(lat1) * Math.cos(distance) + Math.cos(lat1) * Math.sin(distance) * Math.cos(bearing),
    );
    const newLon =
      lon1 +
      Math.atan2(
        Math.sin(bearing) * Math.sin(distance) * Math.cos(lat1),
        Math.cos(distance) - Math.sin(lat1) * Math.sin(newLat),
      );
    return [newLon / RAD, newLat / RAD];
  });
}

const CIRCLE_CORNERS = 72;

/** A circle with the given size as polygon rings. */
export function circle(center, sizeKm2) {
  const radiusDeg = Math.sqrt((sizeKm2 * 1e6) / Math.PI) / EARTH_RADIUS_M / RAD;
  const north = Array.from(
    { length: CIRCLE_CORNERS + 1 },
    (_, i) => (i % CIRCLE_CORNERS) * (360 / CIRCLE_CORNERS),
  );
  return [north.map((bearing) => moveRing([[0, radiusDeg]], [0, 0], center, bearing)[0])];
}

export function isInside([x, y], rings) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

function distanceToEdges([x, y], rings, lonScale) {
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = [(ring[i - 1][0] - x) * lonScale, ring[i - 1][1] - y];
      const [dx, dy] = [(ring[i][0] - ring[i - 1][0]) * lonScale, ring[i][1] - ring[i - 1][1]];
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best;
}

const LABEL_GRID = 24;

/** The grid point inside the polygon that is farthest from its border. */
export function labelPoint(rings) {
  const [[west, south], [east, north]] = boundsOf([rings]);
  const lonScale = Math.cos(((south + north) / 2) * RAD);
  let best = { distance: -1, point: rings[0][0] };
  for (let i = 1; i < LABEL_GRID; i++) {
    for (let j = 1; j < LABEL_GRID; j++) {
      const point = [
        west + ((east - west) * i) / LABEL_GRID,
        south + ((north - south) * j) / LABEL_GRID,
      ];
      if (!isInside(point, rings)) continue;
      const distance = distanceToEdges(point, rings, lonScale);
      if (distance > best.distance) best = { distance, point };
    }
  }
  return best.point;
}
