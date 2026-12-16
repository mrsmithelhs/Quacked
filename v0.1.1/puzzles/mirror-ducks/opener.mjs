const SVG_NS = 'http://www.w3.org/2000/svg';

function appendSvgText(parent, { x, y, text, fill = '#0f172a', size = 8.5, weight = 800, anchor = 'start' }) {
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

function paddleDuck(x, teal) {
  const color = teal ? '#23d2be' : '#ffce32';
  return `<g transform="translate(${x} 61)" stroke-linejoin="round">
    <path d="M-11 0Q-6 3 -4 -1C-8 -12 9 -14 8 -3L6 1Q11 10 -1 10Q-10 10 -11 0Z" fill="${color}" stroke="#14213a" stroke-width="1.4"/>
    <path d="M5 -4L12 -2L5 0Z" fill="#ff8922" stroke="#842c12" stroke-width=".8"/>
    <path d="M-7 3Q-3 2 2 5Q-5 9 -7 3Z" fill="#fff4bc"/>
    <circle cx="2" cy="-5" r="1.6" fill="#14213a"/>
  </g>`;
}

const SCENE_1_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#ecfdf5" />
  <rect x="12" y="18" width="84" height="88" rx="8" fill="#d1fae5" stroke="#0f766e" stroke-width="1.6" />
  <rect x="124" y="18" width="84" height="88" rx="8" fill="#cffafe" stroke="#0e7490" stroke-width="1.6" />
  <line x1="40" y1="18" x2="40" y2="106" stroke="#99f6e4" stroke-width="1" />
  <line x1="68" y1="18" x2="68" y2="106" stroke="#99f6e4" stroke-width="1" />
  <line x1="12" y1="47" x2="96" y2="47" stroke="#99f6e4" stroke-width="1" />
  <line x1="12" y1="77" x2="96" y2="77" stroke="#99f6e4" stroke-width="1" />
  <line x1="152" y1="18" x2="152" y2="106" stroke="#a5f3fc" stroke-width="1" />
  <line x1="180" y1="18" x2="180" y2="106" stroke="#a5f3fc" stroke-width="1" />
  <line x1="124" y1="47" x2="208" y2="47" stroke="#a5f3fc" stroke-width="1" />
  <line x1="124" y1="77" x2="208" y2="77" stroke="#a5f3fc" stroke-width="1" />
  <path d="M103 62 L117 62 M113 57 L118 62 L113 67" fill="none" stroke="#0f766e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" class="md-op-glide-arrow" />
  <path d="M34 62 L54 62 M50 58 L55 62 L50 66" fill="none" stroke="#b45309" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="md-op-glide-arrow" />
  <path d="M146 62 L166 62 M162 58 L167 62 L162 66" fill="none" stroke="#0e7490" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="md-op-glide-arrow" />
  <g class="md-op-duck-a">
    ${paddleDuck(26, false)}
  </g>
  <g class="md-op-duck-b">
    ${paddleDuck(138, true)}
  </g>
  <polygon points="82,52 85,59 92,59 86,63 88,70 82,66 76,70 78,63 72,59 79,59" fill="#fbbf24" stroke="#b45309" stroke-width="1.2" class="md-op-star-a" />
  <polygon points="194,52 197,59 204,59 198,63 200,70 194,66 188,70 190,63 184,59 191,59" fill="#fbbf24" stroke="#b45309" stroke-width="1.2" class="md-op-star-b" />
</svg>`;

const SCENE_2_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#ecfdf5" />
  <rect x="12" y="18" width="84" height="88" rx="8" fill="#d1fae5" stroke="#0f766e" stroke-width="1.6" />
  <rect x="124" y="18" width="84" height="88" rx="8" fill="#cffafe" stroke="#0e7490" stroke-width="1.6" />
  <rect x="52" y="50" width="22" height="24" rx="5" fill="#475569" stroke="#1e293b" stroke-width="1.5" />
  <circle cx="63" cy="62" r="5" fill="#34d399" stroke="#065f46" stroke-width="1" />
  <path d="M46 49 A12 12 0 0 1 46 75" fill="none" stroke="#d97706" stroke-width="2.2" stroke-linecap="round" class="md-op-stall-ripple" />
  <polygon points="31,79 34,85 40,85 35,89 37,95 31,91 25,95 27,89 22,85 28,85" fill="#fde047" stroke="#b45309" stroke-width="1.2" class="md-op-star-a" />
  <g class="md-op-duck-a md-op-duck-a--stall">
    ${paddleDuck(31, false)}
  </g>
  <path d="M148 62 L176 62 M172 58 L177 62 L172 66" fill="none" stroke="#0e7490" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="md-op-glide-arrow" />
  <polygon points="193,52 196,59 203,59 197,63 199,70 193,66 187,70 189,63 183,59 190,59" fill="#fde047" stroke="#b45309" stroke-width="1.2" class="md-op-star-b" />
  <g class="md-op-duck-b md-op-duck-b--catchup">
    ${paddleDuck(141, true)}
  </g>
</svg>`;

export const opener = Object.freeze({
  title: 'How to play Mirror Ducks',
  scenes: Object.freeze([
    Object.freeze({
      id: 'synced-paddle',
      caption: 'Same-way pair, not opposite: one move paddles both ducks the same direction.',
      svgMarkup: SCENE_1_SVG,
      render(stage) {
        renderOpenerSvg(stage, SCENE_1_SVG, (svg) => {
          appendSvgText(svg, { x: 54, y: 12, text: 'Pond A: Gold', fill: '#78350f', size: 8.5, anchor: 'middle' });
          appendSvgText(svg, { x: 166, y: 12, text: 'Pond B: Teal', fill: '#134e4a', size: 8.5, anchor: 'middle' });
          appendSvgText(svg, { x: 110, y: 116, text: 'Both move the same way', fill: '#0f766e', size: 8, anchor: 'middle' });
        });
      },
    }),
    Object.freeze({
      id: 'wall-stall',
      caption: 'Rocks or pond edges stall one duck while the other glides to catch up.',
      svgMarkup: SCENE_2_SVG,
      render(stage) {
        renderOpenerSvg(stage, SCENE_2_SVG, (svg) => {
          appendSvgText(svg, { x: 54, y: 12, text: 'Gold stalls at rock', fill: '#92400e', size: 8, anchor: 'middle' });
          appendSvgText(svg, { x: 166, y: 12, text: 'Teal glides right', fill: '#134e4a', size: 8, anchor: 'middle' });
          appendSvgText(svg, { x: 74, y: 94, text: 'Wait', fill: '#92400e', size: 8, anchor: 'middle' });
          appendSvgText(svg, { x: 166, y: 94, text: 'Catch up!', fill: '#0e7490', size: 8, anchor: 'middle' });
        });
      },
    }),
  ]),
});
