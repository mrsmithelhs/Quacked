import { sanitizeSvgIntoSlot } from './svg-sanitize.mjs';

/**
 * Safely parses and mounts static SVG markup into a container element,
 * deduplicating internal `<defs>` IDs across repeated mounts.
 */
export function mountSafeSvg(slot, svgMarkup) {
  if (!slot) return false;
  return sanitizeSvgIntoSlot(slot, svgMarkup);
}

/**
 * Marks a status element with `[data-daily-status="true"]` so shared QA/playtest
 * drivers can locate visible puzzle status readouts without central selectors.
 */
export function setDailyStatus(el, text, { tone = null } = {}) {
  if (!el) return null;
  el.dataset.dailyStatus = 'true';
  if (tone !== null && tone !== undefined) {
    el.dataset.tone = String(tone);
  }
  el.textContent = text == null ? '' : String(text);
  return el;
}

export function focusElementSafely(el) {
  if (el && typeof el.focus === 'function') {
    el.focus({ preventScroll: true });
  }
}
