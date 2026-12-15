const SVG_NS = 'http://www.w3.org/2000/svg';

function appendSvgText(parent, { x, y, text, fill = '#e2e8f0', size = 8, weight = 800, anchor = 'start' }) {
  const el = document.createElementNS(SVG_NS, 'text');
  el.setAttribute('x', String(x));
  el.setAttribute('y', String(y));
  el.setAttribute('fill', fill);
  el.setAttribute('font-size', String(size));
  el.setAttribute('font-weight', String(weight));
  el.setAttribute('font-family', 'system-ui, -apple-system, sans-serif');
  if (anchor !== 'start') el.setAttribute('text-anchor', anchor);
  el.textContent = text;
  parent.append(el);
}

function renderOpenerSvg(stage, svgMarkup, addLabels) {
  stage.innerHTML = '';
  if (typeof DOMParser === 'undefined') return;
  const doc = new DOMParser().parseFromString(svgMarkup.trim(), 'image/svg+xml');
  const svg = doc?.documentElement;
  if (!svg || svg.tagName.toLowerCase() !== 'svg') return;
  const imported = document.importNode(svg, true);
  addLabels(imported);
  stage.append(imported);
}

const SCENE_1_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#070d18" />
  <rect x="18" y="16" width="184" height="88" rx="8" fill="#0d172a" stroke="#263c62" stroke-width="1.5" />
  <line x1="28" y1="45" x2="192" y2="45" stroke="#1e3152" stroke-width="2" stroke-linecap="round" />
  <line x1="28" y1="78" x2="192" y2="78" stroke="#1e3152" stroke-width="2" stroke-linecap="round" />
  <rect x="112" y="18" width="20" height="8" rx="2" fill="#0e7490" stroke="#67e8f9" stroke-width="1.1" />
  <rect x="117" y="26" width="10" height="72" rx="2" fill="#22d3ee" opacity="0.24" class="sw-op-beam-clean" />
  <line x1="122" y1="26" x2="122" y2="98" stroke="#a5f3fc" stroke-width="3" stroke-linecap="round" class="sw-op-beam-clean" />
  <g class="sw-op-tray-static">
    <rect x="40" y="33" width="106" height="24" rx="5" fill="#1e2f4d" stroke="#4b6894" stroke-width="1.4" />
    <rect x="52" y="38" width="22" height="14" rx="3" fill="#334155" stroke="#64748b" stroke-width="1" />
    <rect x="82" y="38" width="22" height="14" rx="3" fill="#0f253f" stroke="#38bdf8" stroke-width="1" />
    <rect x="111" y="38" width="22" height="14" rx="3" fill="#083344" stroke="#22d3ee" stroke-width="1.3" />
  </g>
  <g class="sw-op-tray-slide">
    <rect x="70" y="66" width="106" height="24" rx="5" fill="#1e2f4d" stroke="#67e8f9" stroke-width="1.4" />
    <rect x="82" y="71" width="22" height="14" rx="3" fill="#4c0519" stroke="#fb7185" stroke-width="1.1" />
    <rect x="111" y="71" width="22" height="14" rx="3" fill="#083344" stroke="#22d3ee" stroke-width="1.3" />
    <rect x="141" y="71" width="22" height="14" rx="3" fill="#334155" stroke="#64748b" stroke-width="1" />
    <path d="M48 78 H63 M58 73 L64 78 L58 83" fill="none" stroke="#67e8f9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  </g>
  <rect x="113" y="96" width="18" height="6" rx="2" fill="#10b981" class="sw-op-beam-clean" />
</svg>`;

const SCENE_2_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#070d18" />
  <rect x="14" y="16" width="192" height="88" rx="8" fill="#0d172a" stroke="#263c62" stroke-width="1.5" />
  <rect x="46" y="18" width="20" height="7" rx="2" fill="#334155" stroke="#94a3b8" stroke-width="1" />
  <line x1="56" y1="25" x2="56" y2="39" stroke="#94a3b8" stroke-width="2.2" />
  <rect x="134" y="18" width="20" height="7" rx="2" fill="#9f1239" stroke="#fda4af" stroke-width="1" />
  <line x1="144" y1="25" x2="144" y2="39" stroke="#fde047" stroke-width="2.2" />
  <rect x="28" y="34" width="152" height="24" rx="5" fill="#1e2f4d" stroke="#4b6894" stroke-width="1.4" />
  <rect x="42" y="39" width="28" height="14" rx="3" fill="#334155" stroke="#94a3b8" stroke-width="1.3" />
  <rect x="86" y="39" width="28" height="14" rx="3" fill="#0f253f" stroke="#38bdf8" stroke-width="1" />
  <rect x="130" y="39" width="28" height="14" rx="3" fill="#451a03" stroke="#fbbf24" stroke-width="1.4" />
  <rect x="28" y="68" width="152" height="24" rx="5" fill="#1e2f4d" stroke="#4b6894" stroke-width="1.4" />
  <rect x="42" y="73" width="28" height="14" rx="3" fill="#0f253f" stroke="#38bdf8" stroke-width="1.3" />
  <circle cx="56" cy="80" r="3.5" fill="#38bdf8" opacity="0.7" />
  <rect x="86" y="73" width="28" height="14" rx="3" fill="#0f253f" stroke="#38bdf8" stroke-width="1" />
  <rect x="130" y="73" width="28" height="14" rx="3" fill="#0f2922" stroke="#34d399" stroke-width="1.3" />
  <circle cx="144" cy="80" r="3.5" fill="#34d399" opacity="0.75" />
  <g class="sw-op-pin-drop">
    <path d="M137 29 H151 V39 L144 45 L137 39 Z" fill="#fbbf24" stroke="#fef3c7" stroke-width="1.2" stroke-linejoin="round" />
  </g>
  <line x1="56" y1="55" x2="56" y2="71" stroke="#38bdf8" stroke-width="2" stroke-dasharray="3 3" class="sw-op-shielded" />
  <line x1="144" y1="55" x2="144" y2="71" stroke="#34d399" stroke-width="2" stroke-dasharray="3 3" class="sw-op-shielded" />
</svg>`;

export function createOpener(packOrView = null) {
  const cleanCols = Number.isInteger(packOrView?.requiredCleanCols) && packOrView.requiredCleanCols > 0
    ? packOrView.requiredCleanCols
    : null;
  const maxPins = Number.isInteger(packOrView?.maxPins) && packOrView.maxPins > 0
    ? packOrView.maxPins
    : null;
  const maxShift = Number.isInteger(packOrView?.maxShift) && packOrView.maxShift >= 1
    ? packOrView.maxShift
    : (Number.isInteger(packOrView?.cols) && Number.isInteger(packOrView?.trayWidth)
      ? packOrView.cols - packOrView.trayWidth
      : null);

  const stopsPhrase = maxShift === 1
    ? 'Left or Right'
    : maxShift === 2
      ? 'Left, Mid, or Right'
      : maxShift !== null
        ? `across ${maxShift + 1} stops`
        : 'sideways';
  const stopsSvgLabel = maxShift === 1
    ? 'L / R tray stops'
    : maxShift === 2
      ? 'L / Mid / R tray stops'
      : maxShift !== null
        ? `0..${maxShift} tray stops`
        : 'Tray stops';
  const scene1Caption = cleanCols !== null
    ? `Slide trays ${stopsPhrase} to open ${cleanCols} clean laser ${cleanCols === 1 ? 'column' : 'columns'} top-to-bottom.`
    : 'Slide trays sideways to open clean laser columns top-to-bottom.';
  const scene2Caption = maxPins !== null
    ? `Walls and ${maxPins} Shield ${maxPins === 1 ? 'Pin' : 'Pins'} block beams to protect glitches stacked below.`
    : 'Concrete walls and Shield Pins both block beams to protect glitches below.';

  return Object.freeze({
    title: 'How to play Slidewall',
    scenes: Object.freeze([
      Object.freeze({
        id: 'align-beams',
        caption: scene1Caption,
        svgMarkup: SCENE_1_SVG,
        render(stage) {
          renderOpenerSvg(stage, SCENE_1_SVG, (svg) => {
            appendSvgText(svg, { x: 110, y: 12, text: stopsSvgLabel, fill: '#7dd3fc', size: 8, anchor: 'middle' });
            appendSvgText(svg, { x: 110, y: 115, text: 'Clean beam hits receiver', fill: '#6ee7b7', size: 8, anchor: 'middle' });
          });
        },
      }),
      Object.freeze({
        id: 'stack-and-pin',
        caption: scene2Caption,
        svgMarkup: SCENE_2_SVG,
        render(stage) {
          renderOpenerSvg(stage, SCENE_2_SVG, (svg) => {
            appendSvgText(svg, { x: 56, y: 12, text: 'Wall blocks beam', fill: '#cbd5e1', size: 7.5, anchor: 'middle' });
            appendSvgText(svg, { x: 144, y: 12, text: 'Pin caps stack', fill: '#fde68a', size: 7.5, anchor: 'middle' });
            appendSvgText(svg, { x: 56, y: 114, text: 'WALL SAFE', fill: '#7dd3fc', size: 7.5, anchor: 'middle' });
            appendSvgText(svg, { x: 144, y: 114, text: 'PIN SAFE', fill: '#6ee7b7', size: 7.5, anchor: 'middle' });
          });
        },
      }),
    ]),
  });
}

export const opener = createOpener(null);
