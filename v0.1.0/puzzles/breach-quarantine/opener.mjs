const SVG_NS = 'http://www.w3.org/2000/svg';

function appendSvgText(parent, { x, y, text, fill = '#e0f2fe', size = 8.5, weight = 700, anchor = 'start' }) {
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
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#061624" />
  <rect x="20" y="20" width="44" height="34" rx="6" fill="#7f1d1d" stroke="#f87171" stroke-width="1.6" />
  <rect x="88" y="20" width="44" height="34" rx="6" fill="#122c42" stroke="#2b5b7c" stroke-width="1.4" />
  <rect x="156" y="20" width="44" height="34" rx="6" fill="#92400e" stroke="#f59e0b" stroke-width="1.6" />
  <rect x="20" y="68" width="44" height="34" rx="6" fill="#122c42" stroke="#2b5b7c" stroke-width="1.4" />
  <rect x="88" y="68" width="44" height="34" rx="6" fill="#065f46" stroke="#34d399" stroke-width="1.6" />
  <rect x="156" y="68" width="44" height="34" rx="6" fill="#122c42" stroke="#2b5b7c" stroke-width="1.4" />
  <polygon points="42,27 52,37 42,47 32,37" fill="none" stroke="#fecaca" stroke-width="1.8" />
  <path d="M38 33 L46 41 M46 33 L38 41" stroke="#fecaca" stroke-width="2" stroke-linecap="round" />
  <polygon points="179,27 171,37 177,37 176,47 185,35 179,35" fill="#fde68a" />
  <path d="M104 85 L108 90 L117 79" fill="none" stroke="#a7f3d0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
  <rect x="72" y="24" width="8" height="26" rx="4" fill="#38bdf8" fill-opacity="0.38" stroke="#7dd3fc" stroke-width="1.6" stroke-dasharray="3 2" class="bq-op-seam" />
  <rect x="71" y="22" width="10" height="30" rx="5" fill="#f59e0b" stroke="#fde68a" stroke-width="1.5" class="bq-op-wall-snap" />
  <circle cx="76" cy="37" r="9" fill="none" stroke="#bae6fd" stroke-width="2" class="bq-op-cursor-ring" />
  <rect x="88" y="20" width="44" height="34" rx="6" fill="#047857" fill-opacity="0.72" stroke="#6ee7b7" stroke-width="1.6" class="bq-op-green-step" />
  <path d="M58 37 L69 37 L63 32 M69 37 L63 42" fill="none" stroke="#fca5a5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="bq-op-red-bounce" />
</svg>`;

const SCENE_2_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 124" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="240" height="124" rx="8" fill="#061624" />
  <rect x="10" y="10" width="220" height="44" rx="7" fill="#1e1118" stroke="#f43f5e" stroke-width="1.2" />
  <rect x="18" y="18" width="28" height="28" rx="5" fill="#7f1d1d" stroke="#f87171" stroke-width="1.5" />
  <polygon points="32,23 41,32 32,41 23,32" fill="none" stroke="#fecaca" stroke-width="1.7" />
  <path d="M29 29 L35 35 M35 29 L29 35" stroke="#fecaca" stroke-width="1.8" stroke-linecap="round" />
  <path d="M52 32 H80 M75 27 L80 32 L75 37" fill="none" stroke="#fda4af" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="bq-op-red-bounce" />
  <rect x="86" y="18" width="28" height="28" rx="5" fill="#7f1d1d" stroke="#fb7185" stroke-width="1.6" />
  <polygon points="101,23 95,32 100,32 99,41 106,31 101,31" fill="#fde68a" />
  <rect x="10" y="64" width="220" height="50" rx="7" fill="#0a2436" stroke="#10b981" stroke-width="1.2" />
  <rect x="18" y="72" width="32" height="32" rx="5" fill="#047857" stroke="#6ee7b7" stroke-width="1.6" />
  <path d="M28 88 L32 92 L40 83" fill="none" stroke="#a7f3d0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
  <rect x="78" y="72" width="32" height="32" rx="5" fill="#047857" stroke="#fbbf24" stroke-width="1.6" class="bq-op-relay-tile" />
  <polygon points="95,78 89,88 94,88 93,97 100,87 95,87" fill="#fef08a" />
  <rect x="118" y="75" width="9" height="26" rx="3" fill="#0c1e2e" stroke="#fbbf24" stroke-width="1.5" class="bq-op-gate-frame" />
  <path d="M122.5 76 V100 M119 88 H126" stroke="#fde68a" stroke-width="1.7" class="bq-op-gate-bars" />
  <rect x="134" y="72" width="34" height="32" rx="5" fill="#166534" stroke="#4ade80" stroke-width="1.6" class="bq-op-safe-tile" />
  <polygon points="151,78 153.5,83.5 159.5,84.3 155.2,88.4 156.2,94.3 151,91.5 145.8,94.3 146.8,88.4 142.5,84.3 148.5,83.5" fill="#dcfce7" />
  <rect x="16" y="70" width="36" height="36" rx="7" fill="none" stroke="#34d399" stroke-width="2" class="bq-op-shield-ring" />
  <polygon points="64,83 70,89 64,95 58,89" fill="none" stroke="#fca5a5" stroke-width="1.6" class="bq-op-red-deflect" />
</svg>`;

export const opener = Object.freeze({
  title: 'How to play Breach Quarantine',
  scenes: Object.freeze([
    Object.freeze({
      id: 'tap-block',
      caption: 'Tap dashed gaps between tiles to place walls and block or delay Red Breach.',
      svgMarkup: SCENE_1_SVG,
      render(stage) {
        renderOpenerSvg(stage, SCENE_1_SVG, (svg) => {
          appendSvgText(svg, { x: 42, y: 14, text: 'Breach', fill: '#fca5a5', size: 8, anchor: 'middle' });
          appendSvgText(svg, { x: 178, y: 14, text: 'Relay', fill: '#fde68a', size: 8, anchor: 'middle' });
          appendSvgText(svg, { x: 110, y: 114, text: 'Patch', fill: '#6ee7b7', size: 8, anchor: 'middle' });
        });
      },
    }),
    Object.freeze({
      id: 'relay-safe',
      caption: 'Equal-speed race: if Red reaches Relay first or ties, you lose instantly!',
      svgMarkup: SCENE_2_SVG,
      render(stage) {
        renderOpenerSvg(stage, SCENE_2_SVG, (svg) => {
          appendSvgText(svg, { x: 122, y: 28, text: 'Red at Relay first', fill: '#fda4af', size: 8.5, weight: 800 });
          appendSvgText(svg, { x: 122, y: 40, text: '= Instant Loss', fill: '#fecaca', size: 8.5, weight: 800 });
          appendSvgText(svg, { x: 174, y: 85, text: 'Patch first', fill: '#6ee7b7', size: 8.5, weight: 800 });
          appendSvgText(svg, { x: 174, y: 97, text: 'Unlocks Safe', fill: '#dcfce7', size: 8.5, weight: 700 });
        });
      },
    }),
  ]),
});
