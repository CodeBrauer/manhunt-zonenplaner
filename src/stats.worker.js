import { computeStats } from './stats.js';

let current;

async function loadPopulationBytes(name) {
  const response = await fetch(
    new URL(`${import.meta.env.BASE_URL}pop/${name}`, self.location.origin),
  );
  if (!response.ok) throw new Error(`Population request failed with ${response.status}: ${name}`);
  return response.arrayBuffer();
}

async function decodeImage(buffer) {
  const image = await createImageBitmap(new Blob([buffer]), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const context = new OffscreenCanvas(image.width, image.height).getContext('2d', {
    willReadFrequently: true,
  });
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, image.width, image.height).data;
}

self.onmessage = async ({ data: { id, multiPolygon } }) => {
  current?.abort();
  if (!multiPolygon) return;
  const controller = new AbortController();
  current = controller;
  try {
    const result = await computeStats(multiPolygon, {
      loadPopulationBytes,
      decodeImage,
      signal: controller.signal,
      onProgress: (progress) => self.postMessage({ id, progress }),
    });
    self.postMessage({ id, result });
  } catch (error) {
    if (!controller.signal.aborted) self.postMessage({ id, error: error.message });
  }
};
