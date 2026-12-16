const SVG_NS = 'http://www.w3.org/2000/svg';

function appendSvgText(parent, { x, y, text, fill = '#1e293b', size = 9, weight = 700, anchor = 'start' }) {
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

function renderLabeledOpenerSvg(stage, svgMarkup, addLabels) {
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
  <rect x="0" y="0" width="240" height="124" rx="8" fill="#f1f5f9" />
  <rect x="12" y="8" width="118" height="18" rx="9" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.2" />
  <g class="prg-op-bar-a">
    <rect x="12" y="32" width="118" height="22" rx="6" fill="#ffffff" stroke="#94a3b8" stroke-width="1.4" />
  </g>
  <g class="prg-op-bar-b">
    <rect x="12" y="60" width="118" height="22" rx="6" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.8" />
  </g>
  <rect x="12" y="88" width="118" height="22" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.4" />
  <rect x="166" y="30" width="60" height="32" rx="7" fill="#ecfdf5" stroke="#10b981" stroke-width="1.6" />
  <rect x="166" y="72" width="60" height="32" rx="7" fill="#fffbeb" stroke="#f59e0b" stroke-width="1.6" />
  <circle cx="144" cy="43" r="6" fill="#1d4ed8" class="prg-op-guest-dot" />
</svg>`;

const SCENE_2_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 124" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="240" height="124" rx="8" fill="#f1f5f9" />
  <rect x="14" y="12" width="212" height="66" rx="9" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.4" />
  <rect x="24" y="22" width="58" height="46" rx="6" fill="#ecfdf5" stroke="#10b981" stroke-width="1.5" />
  <rect x="36" y="44" width="12" height="12" rx="3" fill="#059669" class="prg-op-pip-1" />
  <rect x="54" y="44" width="12" height="12" rx="3" fill="#059669" class="prg-op-pip-2" />
  <rect x="91" y="22" width="58" height="46" rx="6" fill="#ecfdf5" stroke="#10b981" stroke-width="1.5" />
  <rect x="98" y="44" width="11" height="11" rx="3" fill="#059669" class="prg-op-pip-2" />
  <rect x="114" y="44" width="11" height="11" rx="3" fill="#059669" class="prg-op-pip-3" />
  <rect x="130" y="44" width="11" height="11" rx="3" fill="#059669" class="prg-op-pip-4" />
  <rect x="158" y="22" width="58" height="46" rx="6" fill="#ecfdf5" stroke="#10b981" stroke-width="1.5" />
  <rect x="165" y="44" width="11" height="11" rx="3" fill="#059669" class="prg-op-pip-2" />
  <rect x="181" y="44" width="11" height="11" rx="3" fill="#059669" class="prg-op-pip-3" />
  <rect x="197" y="44" width="11" height="11" rx="3" fill="#059669" class="prg-op-pip-4" />
  <g class="prg-op-test-btn">
    <rect x="66" y="86" width="108" height="28" rx="8" fill="#059669" stroke="#047857" stroke-width="1.5" />
  </g>
</svg>`;

export const opener = Object.freeze({
  title: 'How to play Priority Rule Gate',
  scenes: Object.freeze([
    Object.freeze({
      id: 'reorder-route',
      caption: 'Reorder rules top-to-bottom - each guest follows the first rule that matches.',
      svgMarkup: SCENE_1_SVG,
      render(stage) {
        renderLabeledOpenerSvg(stage, SCENE_1_SVG, (svg) => {
          appendSvgText(svg, { x: 71, y: 20, text: 'Ada: Press + Bag', fill: '#075985', size: 9, anchor: 'middle' });
          const barA = svg.querySelector('.prg-op-bar-a');
          const barB = svg.querySelector('.prg-op-bar-b');
          if (barA) appendSvgText(barA, { x: 20, y: 46, text: '#1 Bag -> Main', fill: '#334155', size: 9 });
          if (barB) appendSvgText(barB, { x: 20, y: 74, text: '#2 Press -> VIP', fill: '#1d4ed8', size: 9 });
          appendSvgText(svg, { x: 20, y: 102, text: '#3 VIP -> Fast', fill: '#64748b', size: 9 });
          appendSvgText(svg, { x: 196, y: 49, text: 'VIP', fill: '#065f46', size: 10, weight: 800, anchor: 'middle' });
          appendSvgText(svg, { x: 196, y: 91, text: 'Main', fill: '#92400e', size: 10, weight: 800, anchor: 'middle' });
        });
      },
    }),
    Object.freeze({
      id: 'test-balance',
      caption: 'Press Test Gate to balance every lane and meet Special Guest Rules.',
      svgMarkup: SCENE_2_SVG,
      render(stage) {
        renderLabeledOpenerSvg(stage, SCENE_2_SVG, (svg) => {
          appendSvgText(svg, { x: 53, y: 35, text: 'VIP 2/2', fill: '#065f46', size: 8.5, weight: 800, anchor: 'middle' });
          appendSvgText(svg, { x: 120, y: 35, text: 'Fast 3/3', fill: '#065f46', size: 8.5, weight: 800, anchor: 'middle' });
          appendSvgText(svg, { x: 187, y: 35, text: 'Main 3/3', fill: '#065f46', size: 8.5, weight: 800, anchor: 'middle' });
          const btn = svg.querySelector('.prg-op-test-btn');
          if (btn) appendSvgText(btn, { x: 120, y: 104, text: 'Test Gate', fill: '#ffffff', size: 11, weight: 800, anchor: 'middle' });
        });
      },
    }),
  ]),
});
