import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawSelectMode,
  ValidateNotSelfIntersecting,
} from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { OWN_COLOR } from './config.js';
import { boundsCenter, moveRing } from './geo.js';

const COORDINATE_PRECISION = 9;
const validation = (feature, { updateType }) =>
  updateType === 'finish' || updateType === 'commit'
    ? ValidateNotSelfIntersecting(feature)
    : { valid: true };
const CORNER_REACH_PX = 24;
const MIN_CORNERS = 3;
const withoutHoles = ([outer]) => [
  outer.map((point) => point.map((v) => Number(v.toFixed(COORDINATE_PRECISION)))),
];

/** Drawing and editing of the own zone. The polygons are kept here, so they survive a basemap switch. */
export function createDrawing(map, { onChange, onShape, onModeChange }) {
  let polygons = [];
  let isEditable = false;
  let draw;
  let isRemovingCorners = false;
  let isSyncPaused = false;

  const isPolygon = ({ geometry, properties }) =>
    geometry.type === 'Polygon' && properties.mode === 'polygon';
  const isFinished = (feature) => isPolygon(feature) && !feature.properties.currentlyDrawing;
  const finishedFeatures = () => draw.getSnapshot().filter(isFinished);
  /** The corners set so far. The last point of an open polygon only follows the mouse. */
  function openCorners(features) {
    const open = features.find(({ properties }) => properties.currentlyDrawing);
    if (!open) return [];
    return open.geometry.coordinates[0].slice(0, open.properties.committedCoordinateCount);
  }
  /** Reports the current shapes, also in the middle of drawing or dragging. */
  function reportShape() {
    const features = draw.getSnapshot().filter(isPolygon);
    onShape(
      features.map(({ geometry }) => geometry.coordinates),
      openCorners(features),
    );
  }
  const setMode = (mode) => {
    isRemovingCorners = mode === 'corners';
    const drawMode = isRemovingCorners ? 'static' : mode;
    if (draw.getMode() !== drawMode) draw.setMode(drawMode);
    onModeChange(mode);
  };
  const sync = () => {
    polygons = finishedFeatures().map(({ geometry }) => geometry.coordinates);
    onChange(polygons);
    reportShape();
  };
  /** The library also removes the corner points of a selected polygon, which must not count as a deletion. */
  function withoutSync(update) {
    isSyncPaused = true;
    try {
      update();
    } finally {
      isSyncPaused = false;
    }
  }
  const reshape = (id, rings) =>
    withoutSync(() =>
      draw.updateFeatureGeometry(id, { type: 'Polygon', coordinates: withoutHoles(rings) }),
    );

  /** The library moves shapes on the flat map, which changes their real size on another latitude. */
  function restoreSize(id) {
    const index = finishedFeatures().findIndex((feature) => feature.id === id);
    const before = polygons[index];
    const after = finishedFeatures()[index].geometry.coordinates;
    const [from, to] = [boundsCenter([before]), boundsCenter([after])];
    reshape(
      id,
      before.map((ring) => moveRing(ring, from, to, 0)),
    );
  }

  const addAll = (items) => {
    const results = draw.addFeatures(
      items.map((rings) => ({
        type: 'Feature',
        properties: { mode: 'polygon' },
        geometry: { type: 'Polygon', coordinates: withoutHoles(rings) },
      })),
    );
    results
      .filter(({ valid }) => !valid)
      .forEach(({ reason }) => console.warn('Polygon rejected', reason));
  };

  /** Works by tap or click, because touch screens have no right click. */
  function removeCorner({ point }) {
    if (!isRemovingCorners) return;
    const corners = polygons.flatMap(([outer], polygon) =>
      outer
        .slice(1)
        .map((lngLat, index) => ({ polygon, index, distance: map.project(lngLat).dist(point) })),
    );
    const nearest = corners.reduce(
      (best, corner) => (corner.distance < best.distance ? corner : best),
      { distance: CORNER_REACH_PX },
    );
    if (nearest.polygon === undefined || polygons[nearest.polygon][0].length - 1 <= MIN_CORNERS)
      return;
    const remaining = polygons[nearest.polygon][0].slice(1).toSpliced(nearest.index, 1);
    const items = polygons.with(nearest.polygon, [[remaining.at(-1), ...remaining]]);
    withoutSync(() => draw.clear());
    addAll(items);
    sync();
  }
  map.on('click', removeCorner);

  function start() {
    draw = new TerraDraw({
      adapter: new TerraDrawMapLibreGLAdapter({ map, coordinatePrecision: COORDINATE_PRECISION }),
      modes: [
        new TerraDrawPolygonMode({
          validation,
          styles: {
            fillColor: OWN_COLOR,
            fillOpacity: 0.05,
            outlineColor: OWN_COLOR,
            outlineWidth: 3,
            closingPointColor: OWN_COLOR,
            closingPointWidth: 7,
            closingPointOutlineColor: '#ffffff',
            closingPointOutlineWidth: 2,
          },
        }),
        new TerraDrawSelectMode({
          flags: {
            polygon: {
              feature: {
                draggable: true,
                coordinates: { midpoints: true, draggable: true, deletable: true },
                validation,
              },
            },
          },
          styles: {
            selectedPolygonColor: OWN_COLOR,
            selectedPolygonFillOpacity: 0.08,
            selectedPolygonOutlineColor: OWN_COLOR,
            selectedPolygonOutlineWidth: 3,
            selectionPointColor: '#ffffff',
            selectionPointWidth: 7,
            selectionPointOutlineColor: OWN_COLOR,
            selectionPointOutlineWidth: 3,
            midPointColor: OWN_COLOR,
            midPointWidth: 4,
            midPointOutlineColor: '#ffffff',
            midPointOutlineWidth: 1,
          },
        }),
      ],
    });
    draw.start();
    if (polygons.length) addAll(polygons);
    setMode(isEditable ? 'select' : 'static');
    draw.on('finish', (id, { mode, action }) => {
      if (action === 'dragFeature') restoreSize(id);
      sync();
      if (mode !== 'polygon') return;
      setMode('select');
      draw.selectFeature(id);
    });
    draw.on('change', (ids, type) => {
      if (type === 'delete' && draw.getMode() === 'select' && !isSyncPaused) sync();
      else reportShape();
    });
  }

  start();
  return {
    startPolygon: () => setMode('polygon'),
    startCornerRemoval: () => setMode('corners'),
    cancel: () => setMode(isEditable ? 'select' : 'static'),
    setEditable(value) {
      isEditable = value;
      setMode(value ? 'select' : 'static');
    },
    replaceAll(items) {
      withoutSync(() => draw.clear());
      if (items.length) addAll(items);
      setMode(isEditable ? 'select' : 'static');
      sync();
    },
    /** Shows the same polygons in another place. The move only counts after commitMove(). */
    move: (items) => finishedFeatures().forEach(({ id }, i) => reshape(id, items[i])),
    commitMove: sync,
    pause: () => draw.stop(),
    resume: start,
  };
}
