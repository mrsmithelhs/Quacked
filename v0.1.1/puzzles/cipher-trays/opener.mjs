const SVG_NS = 'http://www.w3.org/2000/svg';

function appendSvgText(parent, { x, y, text, fill = '#172554', size = 8.5, weight = 800, anchor = 'middle' }) {
  const el = document.createElementNS(SVG_NS, 'text');
  el.setAttribute('x', String(x));
  el.setAttribute('y', String(y));
  el.setAttribute('fill', fill);
  el.setAttribute('font-size', String(size));
  el.setAttribute('font-weight', String(weight));
  el.setAttribute('font-family', 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace');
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

const SCENE_1_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 124" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="240" height="124" rx="10" fill="#f6efe0" />
  <circle cx="66" cy="64" r="49" fill="#fffdf8" stroke="#172554" stroke-width="1.8" />
  <g class="ct-op-wheel-spin">
    <circle cx="66" cy="64" r="35" fill="#fef3c7" stroke="#0f766e" stroke-width="2" />
    <line x1="66" y1="29" x2="66" y2="37" stroke="#0f766e" stroke-width="2.5" stroke-linecap="round" />
    <line x1="101" y1="64" x2="93" y2="64" stroke="#0f766e" stroke-width="1.6" stroke-linecap="round" />
    <line x1="66" y1="99" x2="66" y2="91" stroke="#0f766e" stroke-width="1.6" stroke-linecap="round" />
    <line x1="31" y1="64" x2="39" y2="64" stroke="#0f766e" stroke-width="1.6" stroke-linecap="round" />
  </g>
  <rect x="55" y="13" width="22" height="33" rx="4" fill="rgba(245, 158, 11, 0.24)" stroke="#b45309" stroke-width="1.5" stroke-dasharray="3 2" class="ct-op-slot-glow" />
  <circle cx="66" cy="64" r="19" fill="#fffdf8" stroke="#172554" stroke-width="1.6" />
  <polygon points="66,8 62,14 70,14" fill="#172554" />
  <g class="ct-op-badge-drop">
    <rect x="128" y="20" width="102" height="34" rx="8" fill="#fef9c3" stroke="#a16207" stroke-width="1.6" />
  </g>
  <rect x="128" y="66" width="102" height="34" rx="8" fill="#fef9c3" stroke="#a16207" stroke-width="1.6" />
</svg>`;

const SCENE_2_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 124" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="240" height="124" rx="10" fill="#f6efe0" />
  <circle cx="66" cy="64" r="49" fill="#fffdf8" stroke="#172554" stroke-width="1.8" />
  <g class="ct-op-wheel-spin">
    <circle cx="66" cy="64" r="35" fill="#fef3c7" stroke="#b45309" stroke-width="2" />
    <line x1="66" y1="29" x2="66" y2="37" stroke="#b45309" stroke-width="2.5" stroke-linecap="round" />
    <line x1="101" y1="64" x2="93" y2="64" stroke="#b45309" stroke-width="1.6" stroke-linecap="round" />
    <line x1="66" y1="99" x2="66" y2="91" stroke="#b45309" stroke-width="1.6" stroke-linecap="round" />
    <line x1="31" y1="64" x2="39" y2="64" stroke="#b45309" stroke-width="1.6" stroke-linecap="round" />
  </g>
  <rect x="55" y="13" width="22" height="33" rx="4" fill="rgba(245, 158, 11, 0.24)" stroke="#b45309" stroke-width="1.5" stroke-dasharray="3 2" class="ct-op-slot-glow" />
  <circle cx="66" cy="64" r="19" fill="#fffdf8" stroke="#172554" stroke-width="1.6" />
  <polygon points="66,8 62,14 70,14" fill="#172554" />
  <rect x="128" y="14" width="102" height="44" rx="8" fill="#ecfdf5" stroke="#059669" stroke-width="1.8" class="ct-op-tile-snap" />
  <rect x="128" y="66" width="102" height="44" rx="8" fill="#fffbeb" stroke="#d97706" stroke-width="1.5" />
  <circle cx="216" cy="27" r="6" fill="#059669" />
  <path d="M213 27 L215 29 L219 24.5" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

export const opener = Object.freeze({
  title: 'How to play Cipher Trays',
  scenes: Object.freeze([
    Object.freeze({
      id: 'single-wheel-decode',
      caption: 'Spin the wheel to align outer cipher letters with inner decoded letters and live-decode badges.',
      svgMarkup: SCENE_1_SVG,
      render(stage) {
        renderOpenerSvg(stage, SCENE_1_SVG, (svg) => {
          appendSvgText(svg, { x: 66, y: 24, text: 'H', fill: '#172554', size: 8 });
          appendSvgText(svg, { x: 66, y: 40, text: 'A', fill: '#0f766e', size: 8 });
          appendSvgText(svg, { x: 66, y: 63, text: '+7', fill: '#172554', size: 9 });
          appendSvgText(svg, { x: 66, y: 74, text: 'H->A', fill: '#0f766e', size: 6.5 });
          const badgeGroup = svg.querySelector('.ct-op-badge-drop') || svg;
          appendSvgText(badgeGroup, { x: 179, y: 40, text: 'MYVN -> FROG', fill: '#1c1917', size: 8 });
          appendSvgText(svg, { x: 179, y: 86, text: 'RKSV -> HAIL', fill: '#44403c', size: 8 });
        });
      },
    }),
    Object.freeze({
      id: 'sort-and-lock-trays',
      caption: 'Sort decoded words into trays, catch cross-shift false friends, and lock each tray green.',
      svgMarkup: SCENE_2_SVG,
      render(stage) {
        renderOpenerSvg(stage, SCENE_2_SVG, (svg) => {
          appendSvgText(svg, { x: 66, y: 24, text: 'K', fill: '#172554', size: 8 });
          appendSvgText(svg, { x: 66, y: 40, text: 'A', fill: '#92400e', size: 8 });
          appendSvgText(svg, { x: 66, y: 63, text: '+10', fill: '#b45309', size: 8.5 });
          appendSvgText(svg, { x: 66, y: 74, text: 'K->A', fill: '#172554', size: 6.5 });
          appendSvgText(svg, { x: 170, y: 30, text: 'STAR · LOCKED', fill: '#064e3b', size: 7.2 });
          appendSvgText(svg, { x: 170, y: 46, text: 'MOON  HALO', fill: '#065f46', size: 8.2 });
          appendSvgText(svg, { x: 179, y: 83, text: 'FALSE FRIEND?', fill: '#92400e', size: 7 });
          appendSvgText(svg, { x: 179, y: 98, text: 'COLD  RAIN', fill: '#78350f', size: 8.2 });
        });
      },
    }),
  ]),
});
