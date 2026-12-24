import { CITIES } from './config.js';

const COPY_FEEDBACK_MS = 2500;

export const $ = (id) => document.getElementById(id);

export const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

/** The badge "S1" of a season city. Empty for all other cities. */
export function seasonBadge(id) {
  const season = Object.keys(CITIES).indexOf(id) + 1;
  if (!season) return [];
  return [
    element(
      'span',
      { className: 'badge', title: `Staffel ${season}` },
      element('span', { ariaHidden: 'true', textContent: `S${season}` }),
      element('span', { className: 'sr', textContent: ` Staffel ${season}` }),
    ),
  ];
}

export const loadJson = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Request failed with ${response.status}: ${url}`);
  return response.json();
};

/** Copies the text and shows the outcome on the button for a moment. */
export async function copyText(button, text, { done, failed }) {
  const label = button.textContent;
  button.disabled = true;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = done;
  } catch {
    button.textContent = failed;
  }
  setTimeout(() => {
    button.textContent = label;
    button.disabled = false;
  }, COPY_FEEDBACK_MS);
}
