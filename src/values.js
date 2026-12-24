import { createCalculation } from './calculation.js';
import { CITIES, METRICS, hasValue } from './config.js';
import { $, element } from './dom.js';
import { areaKm2 } from './geo.js';
import { metricInfo } from './metric-info.js';
import { MAX_AREA_KM2 } from './stats.js';

const PANEL_METRICS = METRICS.filter(({ inPanel }) => inPanel);

/**
 * The panel with the values of a season or of the own plan.
 * getTarget() returns the name and area of the plan, onChange() is called when a calculation moves on.
 */
export function createValues({ seasonStats, getTarget, onChange }) {
  let planStats;

  const calculation = createCalculation({
    onProgress: (progress) => {
      $('progress').value = progress;
    },
    onDone: (key, result) => {
      planStats = { key, ...result };
      onChange();
    },
    onChange,
  });

  const currentPlanStats = (target) =>
    target && planStats?.key === JSON.stringify(target.area) ? planStats : undefined;

  function closestSeason(metric, value) {
    const distance = (city) => Math.abs(metric.value(seasonStats[city]) - value);
    return Object.keys(CITIES).reduce((best, city) =>
      distance(city) < distance(best) ? city : best,
    );
  }

  function renderStats(stats, { compare }) {
    $('stats').replaceChildren(
      ...PANEL_METRICS.filter((metric) => hasValue(metric.value(stats))).map((metric) => {
        const value = metric.value(stats);
        const row = element(
          'div',
          {},
          element('dt', {}, metric.label, ...metricInfo(metric)),
          element('dd', { textContent: metric.format(value) }),
        );
        if (compare) {
          const city = closestSeason(metric, value);
          const closest = `am nächsten: ${CITIES[city]} (${metric.format(metric.value(seasonStats[city]))})`;
          row.append(element('dd', { className: 'closest', textContent: closest }));
        }
        return row;
      }),
    );
  }

  function planHint({ target, isTooLarge, isRunning, result }) {
    if (!target)
      return 'Lege ein altes Spielfeld auf die Karte oder zeichne eine eigene Zone. Dann stehen hier die Werte.';
    if (isTooLarge)
      return `Ab ${MAX_AREA_KM2.toLocaleString('de-DE')} km² berechnet die App nur noch die Fläche.`;
    if (calculation.isRetry) return 'Das hat nicht geklappt. Zweiter Versuch läuft …';
    if (isRunning) return 'Kartendaten werden geladen und ausgewertet …';
    if (calculation.failure)
      return 'Die Berechnung hat auch im zweiten Versuch nicht geklappt. Prüfe deine Internetverbindung und versuche es noch einmal.';
    if (!result) return 'Lädt je nach Größe etwa 5 bis 20 MB Kartendaten.';
    return '';
  }

  function calculate() {
    const target = getTarget();
    if (target) calculation.start(JSON.stringify(target.area), target.area);
  }

  function renderPlan() {
    const target = getTarget();
    calculation.keepOnly(target && JSON.stringify(target.area));
    const result = currentPlanStats(target);
    const area = target ? areaKm2(target.area) : 0;
    const isTooLarge = area > MAX_AREA_KM2;
    const { isRunning, failure } = calculation;

    $('stats-title').textContent = target?.name ?? 'Werte';
    if (target) renderStats(result?.stats ?? { areaKm2: area }, { compare: true });
    else $('stats').replaceChildren();
    $('calculate').hidden = !target || Boolean(result) || isRunning || isTooLarge;
    $('calculate').textContent = failure ? 'Erneut versuchen' : 'Werte berechnen';
    $('progress').hidden = !isRunning;
    $('report').hidden = !failure;
    $('stats-hint').textContent = planHint({ target, isTooLarge, isRunning, result });
  }

  function renderSeason(city) {
    $('stats-title').textContent = CITIES[city];
    renderStats(seasonStats[city], { compare: false });
    $('calculate').hidden = true;
    $('progress').hidden = true;
    $('report').hidden = true;
    $('stats-hint').textContent = '';
  }

  function comparisonCell(metric, stats) {
    const value = metric.value(stats);
    return element('td', { textContent: hasValue(value) ? metric.format(value) : '–' });
  }

  function comparisonRow({ name, stats, className = '' }) {
    return element(
      'tr',
      { className },
      element('th', { scope: 'row', textContent: name }),
      ...PANEL_METRICS.map((metric) => comparisonCell(metric, stats)),
    );
  }

  function showComparison() {
    const target = getTarget();
    const rows = Object.entries(CITIES).map(([city, name]) => ({ name, stats: seasonStats[city] }));
    if (target) {
      const stats = currentPlanStats(target)?.stats ?? { areaKm2: areaKm2(target.area) };
      rows.push({ name: target.name, stats, className: 'own' });
    }
    $('comparison').replaceChildren(
      element(
        'thead',
        {},
        element(
          'tr',
          {},
          element('th', { scope: 'col', textContent: 'Spielfeld' }),
          ...PANEL_METRICS.map((metric) =>
            element('th', { scope: 'col' }, metric.label, ...metricInfo(metric)),
          ),
        ),
      ),
      element('tbody', {}, ...rows.map(comparisonRow)),
    );
    $('comparison-dialog').showModal();
  }

  $('calculate').onclick = calculate;
  $('compare').onclick = showComparison;

  return {
    renderPlan,
    renderSeason,
    /** Lines and stations inside the plan, once its values are calculated. */
    get planTransit() {
      return currentPlanStats(getTarget())?.transit;
    },
    get failure() {
      return calculation.failure;
    },
  };
}
