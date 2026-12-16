const SCENE_1_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#c7ddec" />
  <path d="M14 96 Q38 80 68 88 Q98 72 134 86 Q168 76 206 94 V120 H14 Z" fill="#eaf3fa" opacity="0.75" />
  <line x1="110" y1="10" x2="110" y2="34" stroke="#1e293b" stroke-width="2.4" />
  <g class="sbm-op-beam-rock">
    <line x1="46" y1="34" x2="174" y2="34" stroke="#1e293b" stroke-width="4.5" stroke-linecap="round" />
    <circle cx="110" cy="34" r="5" fill="#f59e0b" stroke="#1e293b" stroke-width="1.8" />
    <line x1="62" y1="34" x2="62" y2="68" stroke="#334155" stroke-width="1.8" />
    <circle cx="62" cy="76" r="14" fill="#f59e0b" stroke="#1e293b" stroke-width="2" />
    <text x="62" y="81" text-anchor="middle" fill="#1f1300" font-size="13" font-weight="800" font-family="system-ui,sans-serif">6</text>
    <line x1="162" y1="34" x2="162" y2="68" stroke="#334155" stroke-width="1.8" />
    <polygon points="162,62 176,76 162,90 148,76" fill="#e11d48" stroke="#1e293b" stroke-width="2" />
    <text x="162" y="80" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="800" font-family="system-ui,sans-serif">4</text>
  </g>
  <text x="82" y="26" text-anchor="middle" fill="#1e3a5f" font-size="9" font-weight="800" font-family="monospace">x2</text>
  <text x="142" y="26" text-anchor="middle" fill="#1e3a5f" font-size="9" font-weight="800" font-family="monospace">x3</text>
</svg>`;

const SCENE_2_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#c7ddec" />
  <path d="M12 100 Q50 86 92 94 Q138 80 208 98 V120 H12 Z" fill="#eaf3fa" opacity="0.72" />
  <line x1="110" y1="8" x2="110" y2="26" stroke="#1e293b" stroke-width="2.4" />
  <line x1="56" y1="26" x2="164" y2="26" stroke="#1e293b" stroke-width="4" stroke-linecap="round" />
  <circle cx="110" cy="26" r="5" fill="#10b981" stroke="#064e3b" stroke-width="1.8" class="sbm-op-glow-bead" />
  <text x="84" y="20" text-anchor="middle" fill="#1e3a5f" font-size="8.5" font-weight="800" font-family="monospace">x2</text>
  <text x="136" y="20" text-anchor="middle" fill="#1e3a5f" font-size="8.5" font-weight="800" font-family="monospace">x2</text>
  <line x1="66" y1="26" x2="66" y2="56" stroke="#334155" stroke-width="1.8" />
  <line x1="27" y1="56" x2="96" y2="56" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round" />
  <circle cx="66" cy="56" r="4.2" fill="#10b981" stroke="#064e3b" stroke-width="1.5" class="sbm-op-glow-bead" />
  <text x="45" y="51" text-anchor="middle" fill="#1e3a5f" font-size="8" font-weight="800" font-family="monospace">x3</text>
  <text x="84" y="51" text-anchor="middle" fill="#1e3a5f" font-size="8" font-weight="800" font-family="monospace">x2</text>
  <line x1="30" y1="56" x2="30" y2="78" stroke="#334155" stroke-width="1.5" />
  <circle cx="30" cy="86" r="10" fill="#f59e0b" stroke="#1e293b" stroke-width="1.8" />
  <text x="30" y="90" text-anchor="middle" fill="#1f1300" font-size="10" font-weight="800" font-family="system-ui,sans-serif">4</text>
  <line x1="90" y1="56" x2="90" y2="78" stroke="#334155" stroke-width="1.5" />
  <polygon points="90,76 100,86 90,96 80,86" fill="#0d9488" stroke="#1e293b" stroke-width="1.8" />
  <text x="90" y="89" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="800" font-family="system-ui,sans-serif">6</text>
  <line x1="154" y1="26" x2="154" y2="66" stroke="#334155" stroke-width="1.8" />
  <polygon points="154,58 168,78 140,78" fill="#1e3a5f" stroke="#0f172a" stroke-width="1.8" />
  <text x="154" y="75" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="800" font-family="system-ui,sans-serif">10</text>
  <rect x="46" y="34" width="40" height="14" rx="7" fill="#0f172a" />
  <text x="66" y="44" text-anchor="middle" fill="#fde047" font-size="8.5" font-weight="800" font-family="monospace">sum 10</text>
</svg>`;

export const opener = Object.freeze({
  title: 'How to play Sky-Balance Mobile',
  scenes: Object.freeze([
    Object.freeze({
      id: 'hang-leverage',
      caption: 'Hang tray weights on hooks so left and right leverage match on every bar.',
      svgMarkup: SCENE_1_SVG,
    }),
    Object.freeze({
      id: 'nested-sum',
      caption: 'Balance lower bars first — their combined weight pulls the upper bar above.',
      svgMarkup: SCENE_2_SVG,
    }),
  ]),
});
