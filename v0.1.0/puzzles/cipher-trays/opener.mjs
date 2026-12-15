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
  <circle cx="72" cy="62" r="50" fill="#fffdf8" stroke="#172554" stroke-width="1.8" />
  <circle cx="72" cy="62" r="38" fill="#fef3c7" stroke="#92400e" stroke-width="1.4" />
  <g class="ct-op-inner-spin">
    <circle cx="72" cy="62" r="26" fill="#ccfbf1" stroke="#0f766e" stroke-width="1.8" />
    <line x1="72" y1="36" x2="72" y2="43" stroke="#0f766e" stroke-width="2.4" stroke-linecap="round" />
    <line x1="98" y1="62" x2="91" y2="62" stroke="#0f766e" stroke-width="1.6" stroke-linecap="round" />
    <line x1="72" y1="88" x2="72" y2="81" stroke="#0f766e" stroke-width="1.6" stroke-linecap="round" />
    <line x1="46" y1="62" x2="53" y2="62" stroke="#0f766e" stroke-width="1.6" stroke-linecap="round" />
  </g>
  <circle cx="72" cy="62" r="14" fill="#fffdf8" stroke="#172554" stroke-width="1.4" />
  <polygon points="72,9 68,15 76,15" fill="#b45309" />
  <rect x="136" y="14" width="90" height="26" rx="6" fill="#fef9c3" stroke="#a16207" stroke-width="1.5" class="ct-op-badge-drop" />
  <rect x="136" y="50" width="90" height="58" rx="8" fill="#f0fdfa" stroke="#0f766e" stroke-width="1.6" />
  <rect x="145" y="72" width="72" height="24" rx="5" fill="#ffffff" stroke="#0d9488" stroke-width="1.4" stroke-dasharray="3 2" class="ct-op-slot-glow" />
</svg>`;

const SCENE_2_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 124" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="240" height="124" rx="10" fill="#f6efe0" />
  <circle cx="66" cy="62" r="50" fill="#fffdf8" stroke="#172554" stroke-width="1.8" />
  <g class="ct-op-outer-spin">
    <circle cx="66" cy="62" r="38" fill="#fef3c7" stroke="#b45309" stroke-width="2" />
    <line x1="66" y1="24" x2="66" y2="32" stroke="#b45309" stroke-width="2.5" stroke-linecap="round" />
    <line x1="104" y1="62" x2="96" y2="62" stroke="#b45309" stroke-width="1.6" stroke-linecap="round" />
    <line x1="66" y1="100" x2="66" y2="92" stroke="#b45309" stroke-width="1.6" stroke-linecap="round" />
    <line x1="28" y1="62" x2="36" y2="62" stroke="#b45309" stroke-width="1.6" stroke-linecap="round" />
  </g>
  <circle cx="66" cy="62" r="24" fill="#d1fae5" stroke="#059669" stroke-width="1.6" />
  <circle cx="66" cy="62" r="12" fill="#fffdf8" stroke="#172554" stroke-width="1.4" />
  <rect x="128" y="14" width="98" height="44" rx="8" fill="#ecfdf5" stroke="#059669" stroke-width="1.6" class="ct-op-tile-snap" />
  <rect x="128" y="66" width="98" height="44" rx="8" fill="#ecfdf5" stroke="#059669" stroke-width="1.6" class="ct-op-tile-snap" />
  <circle cx="212" cy="28" r="6" fill="#059669" />
  <path d="M209 28 L211 30 L215 25.5" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
  <circle cx="212" cy="80" r="6" fill="#059669" />
  <path d="M209 80 L211 82 L215 77.5" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

export const opener = Object.freeze({
  title: 'How to play Cipher Trays',
  scenes: Object.freeze([
    Object.freeze({
      id: 'inner-key-chain',
      caption: 'Find cipher letters on the static outer ring, read decoded letters on the inner ring.',
      svgMarkup: SCENE_1_SVG,
      render(stage) {
        renderOpenerSvg(stage, SCENE_1_SVG, (svg) => {
          appendSvgText(svg, { x: 72, y: 20, text: 'S  T  U', fill: '#172554', size: 7.5 });
          appendSvgText(svg, { x: 72, y: 60, text: '+1', fill: '#0f766e', size: 8.5 });
          appendSvgText(svg, { x: 72, y: 69, text: 'T->S', fill: '#172554', size: 6.5 });
          const badge = svg.querySelector('.ct-op-badge-drop');
          if (badge) {
            appendSvgText(svg, { x: 181, y: 30, text: 'KEY: TUFQ', fill: '#451a03', size: 8.5 });
          }
          appendSvgText(svg, { x: 181, y: 62, text: 'OUTER -> INNER', fill: '#0f766e', size: 7 });
          appendSvgText(svg, { x: 181, y: 87, text: 'STEP: add 2', fill: '#134e4a', size: 8.5 });
        });
      },
    }),
    Object.freeze({
      id: 'outer-sector-sort',
      caption: "Here, +1 plus 2 sets the Outer Dial to +3. Add each sector's Ring +N.",
      svgMarkup: SCENE_2_SVG,
      render(stage) {
        renderOpenerSvg(stage, SCENE_2_SVG, (svg) => {
          appendSvgText(svg, { x: 66, y: 20, text: 'C  D  E', fill: '#172554', size: 7.5 });
          appendSvgText(svg, { x: 66, y: 60, text: '+3', fill: '#b45309', size: 8.5 });
          appendSvgText(svg, { x: 66, y: 69, text: 'D->A', fill: '#172554', size: 6.5 });
          appendSvgText(svg, { x: 168, y: 31, text: 'STAR Ring +0 (+3)', fill: '#064e3b', size: 7 });
          appendSvgText(svg, { x: 168, y: 45, text: 'MOON  HALO', fill: '#065f46', size: 8 });
          appendSvgText(svg, { x: 168, y: 83, text: 'RIVER Ring +4 (+7)', fill: '#064e3b', size: 7 });
          appendSvgText(svg, { x: 168, y: 97, text: 'RAFT  DOCK', fill: '#065f46', size: 8 });
        });
      },
    }),
  ]),
});
