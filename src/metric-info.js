import { element } from './dom.js';

const GAP_PX = 6;
const EDGE_PX = 8;
const ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.75"/><path d="M8 7.25v4M8 4.5v.5"/></svg>';

const clamp = (value, max) => Math.max(EDGE_PX, Math.min(value, max - EDGE_PX));

/** Below the button, or above it if there is no room. */
function place(popover, button) {
  const anchor = button.getBoundingClientRect();
  const { width, height } = popover.getBoundingClientRect();
  const below = anchor.bottom + GAP_PX;
  const isRoomBelow = below + height <= innerHeight - EDGE_PX;
  popover.style.left = `${clamp(anchor.left + anchor.width / 2 - width / 2, innerWidth - width)}px`;
  popover.style.top = `${isRoomBelow ? below : clamp(anchor.top - GAP_PX - height, innerHeight - height)}px`;
}

/** An info button and the popover that explains the metric. Both belong next to its label. */
export function metricInfo({ label, info }) {
  const popover = element('div', { className: 'metric-popover', popover: 'auto' });
  popover.append(element('strong', { textContent: label }), element('p', { textContent: info }));
  const button = element('button', {
    type: 'button',
    className: 'metric-info',
    ariaLabel: `Was bedeutet ${label}?`,
    innerHTML: ICON,
    popoverTargetElement: popover,
  });
  const close = () => popover.hidePopover();
  popover.addEventListener('toggle', ({ newState }) => {
    if (newState !== 'open') {
      window.removeEventListener('scroll', close, true);
      return;
    }
    place(popover, button);
    window.addEventListener('scroll', close, true);
  });
  return [button, popover];
}
