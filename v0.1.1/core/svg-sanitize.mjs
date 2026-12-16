const ALLOWED_SVG_ELEMENTS = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'polygon',
  'polyline',
  'line',
  'defs',
  'lineargradient',
  'stop',
  'clippath',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'viewbox',
  'width',
  'height',
  'd',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'points',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'transform',
  'offset',
  'stop-color',
  'stop-opacity',
  'id',
  'class',
  'clip-path',
  'aria-hidden',
  'focusable',
  'xmlns',
]);

function hasUnsafeSvgAttrValue(rawValue, attrName = '') {
  const raw = String(rawValue ?? '');
  if (raw.includes('\\') || raw.includes('/*') || /[\u0000-\u001f\u007f]/.test(raw)) {
    return true;
  }
  if (attrName === 'class') {
    return !/^[a-zA-Z0-9_-]+(\s+[a-zA-Z0-9_-]+)*$/.test(raw.trim());
  }
  const collapsed = raw.replace(/\s+/g, '').toLowerCase();
  if (
    collapsed.includes('javascript:') ||
    collapsed.includes('vbscript:') ||
    collapsed.includes('data:')
  ) {
    return true;
  }
  if (/\burl\s*\(/i.test(raw) || collapsed.includes('url(')) {
    return !/^url\(\s*['"]?#[a-zA-Z0-9_-]+['"]?\s*\)$/i.test(raw.trim());
  }
  return false;
}

let svgInstanceCounter = 0;

export function sanitizeSvgIntoSlot(slot, svgMarkup) {
  slot.innerHTML = '';
  if (typeof svgMarkup !== 'string' || !svgMarkup.trim() || typeof DOMParser === 'undefined') {
    slot.hidden = true;
    return false;
  }
  try {
    let markup = svgMarkup.trim();
    if (/^<svg\b(?![^>]*\bxmlns\s*=)/i.test(markup)) {
      markup = markup.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const parser = new DOMParser();
    const doc = parser.parseFromString(markup, 'image/svg+xml');
    const svgEl = doc?.documentElement;
    if (
      !svgEl ||
      svgEl.tagName.toLowerCase() !== 'svg' ||
      svgEl.namespaceURI !== 'http://www.w3.org/2000/svg' ||
      doc.querySelector('parsererror') ||
      doc.getElementsByTagName('parsererror').length > 0
    ) {
      slot.hidden = true;
      return false;
    }
    for (const el of [...svgEl.querySelectorAll('*')]) {
      if (!el.isConnected) continue;
      if (!ALLOWED_SVG_ELEMENTS.has(el.tagName.toLowerCase())) {
        el.remove();
      }
    }
    for (const el of [svgEl, ...svgEl.querySelectorAll('*')]) {
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        if (!ALLOWED_SVG_ATTRS.has(name) || hasUnsafeSvgAttrValue(attr.value, name)) {
          el.removeAttribute(attr.name);
        }
      }
    }
    const idMap = new Map();
    const suffix = `-i${++svgInstanceCounter}`;
    for (const el of svgEl.querySelectorAll('[id]')) {
      const oldId = el.getAttribute('id');
      if (!oldId) continue;
      const newId = `${oldId}${suffix}`;
      idMap.set(oldId, newId);
      el.setAttribute('id', newId);
    }
    if (idMap.size > 0) {
      for (const el of [svgEl, ...svgEl.querySelectorAll('*')]) {
        for (const attrName of ['fill', 'stroke', 'clip-path']) {
          const val = el.getAttribute(attrName);
          if (!val) continue;
          const m = /^url\(\s*(['"]?)#([a-zA-Z0-9_-]+)\1\s*\)$/i.exec(val.trim());
          if (m && idMap.has(m[2])) {
            el.setAttribute(attrName, `url(#${idMap.get(m[2])})`);
          }
        }
      }
    }
    slot.append(document.importNode(svgEl, true));
    slot.hidden = false;
    return true;
  } catch {
    slot.hidden = true;
    return false;
  }
}
