/** Add the x positions where the rings cross each scan line. Line i lies at y = (i + 0.5) * step. */
export function addCrossings(rings, lines, step, offsetX = 0, offsetY = 0) {
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      let [x1, y1, x2, y2] = [
        ring[j][0] - offsetX,
        ring[j][1] - offsetY,
        ring[i][0] - offsetX,
        ring[i][1] - offsetY,
      ];
      if (y1 === y2) continue;
      if (y1 > y2) [x1, y1, x2, y2] = [x2, y2, x1, y1];
      const first = Math.max(0, Math.ceil(y1 / step - 0.5));
      const last = Math.min(lines.length - 1, Math.ceil(y2 / step - 0.5) - 1);
      for (let line = first; line <= last; line++) {
        lines[line].push(x1 + (((line + 0.5) * step - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
  }
}

export const emptyLines = (count) => Array.from({ length: count }, () => []);

/** Turn sorted crossings into [start, end] spans (even-odd rule), cut to 0..max. */
export function toSpans(crossings, max) {
  crossings.sort((a, b) => a - b);
  const spans = [];
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const start = Math.max(0, crossings[i]);
    const end = Math.min(max, crossings[i + 1]);
    if (end > start) spans.push([start, end]);
  }
  return spans;
}

export function mergeSpans(spans) {
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [start, end] of spans) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

export function overlapLength(a, b) {
  let total = 0;
  for (const [start1, end1] of a) {
    for (const [start2, end2] of b)
      total += Math.max(0, Math.min(end1, end2) - Math.max(start1, start2));
  }
  return total;
}
