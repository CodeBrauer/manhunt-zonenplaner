import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawSelectMode,
  ValidateNotSelfIntersecting,
} from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { OWN_COLOR } from './config.js';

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

  const isPolygon = ({ geometry, properties }) =>
    geometry.type === 'Polygon' && properties.mode === 'polygon';
  const isFinished = (feature) => isPolygon(feature) && !feature.properties.currentlyDrawing;
  /** Reports the current shapes, also in the middle of drawing or dragging. */
  const reportShape = () =>
    onShape(
      draw
        .getSnapshot()
        .filter(isPolygon)
        .map(({ geometry }) => geometry.coordinates),
    );
  const setMode = (mode) => {
    isRemovingCorners = mode === 'corners';
    const drawMode = isRemovingCorners ? 'static' : mode;
    if (draw.getMode() !== drawMode) draw.setMode(drawMode);
    onModeChange(mode);
  };
  const sync = () => {
    polygons = draw
      .getSnapshot()
      .filter(isFinished)
      .map(({ geometry }) => geometry.coordinates);
    onChange(polygons);
    reportShape();
  };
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
    draw.clear();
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
    draw.on('finish', (id, { mode }) => {
      sync();
      if (mode !== 'polygon') return;
      setMode('select');
      draw.selectFeature(id);
    });
    draw.on('change', (ids, type) => {
      if (type === 'delete' && draw.getMode() === 'select') sync();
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
      draw.clear();
      if (items.length) addAll(items);
      setMode(isEditable ? 'select' : 'static');
      sync();
    },
    pause: () => draw.stop(),
    resume: start,
  };
}
