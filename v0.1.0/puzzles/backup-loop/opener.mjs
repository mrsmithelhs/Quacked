export const opener = Object.freeze({
  title: 'How to play Backup Loop',
  scenes: Object.freeze([
    Object.freeze({
      id: 'single-wire-snaps',
      caption: 'A single cable leaves booths exposed. If scissors snip one wire, the booth loses power.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#eef6fb" />
  <rect x="12" y="12" width="196" height="96" rx="8" fill="#ffffff" stroke="#94a3b8" stroke-width="1.6" />
  <line x1="56" y1="60" x2="104" y2="60" stroke="#0f766e" stroke-width="4.5" stroke-linecap="round" />
  <line x1="116" y1="60" x2="164" y2="60" stroke="#d97706" stroke-width="4.5" stroke-dasharray="5 4" stroke-linecap="round" class="bl-op-weak-wire" />
  <g class="bl-op-scissors">
    <circle cx="104" cy="36" r="4.5" fill="none" stroke="#b45309" stroke-width="2" />
    <circle cx="116" cy="36" r="4.5" fill="none" stroke="#b45309" stroke-width="2" />
    <line x1="106" y1="40" x2="114" y2="56" stroke="#475569" stroke-width="2.4" stroke-linecap="round" />
    <line x1="114" y1="40" x2="106" y2="56" stroke="#475569" stroke-width="2.4" stroke-linecap="round" />
  </g>
  <g>
    <rect x="28" y="42" width="32" height="36" rx="6" fill="#0f2942" stroke="#0f766e" stroke-width="2" />
    <rect x="38" y="50" width="12" height="20" rx="2" fill="#2dd4bf" />
  </g>
  <g class="bl-op-dim-booth">
    <rect x="160" y="44" width="32" height="34" rx="6" fill="#fff1f2" stroke="#e11d48" stroke-width="2" />
    <path d="M158 46 L163 36 H189 L194 46 Z" fill="#f43f5e" stroke="#9f1239" stroke-width="1.4" stroke-linejoin="round" />
    <rect x="169" y="55" width="14" height="10" rx="2" fill="#fecdd3" />
  </g>
</svg>`,
    }),
    Object.freeze({
      id: 'close-the-loop',
      caption: 'Add backup cables to close a loop. Every booth keeps green power around any cut.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#eef6fb" />
  <rect x="12" y="12" width="196" height="96" rx="8" fill="#ffffff" stroke="#94a3b8" stroke-width="1.6" />
  <path d="M46 46 V28 H174 V46" fill="none" stroke="#94a3b8" stroke-width="4" stroke-dasharray="4 4" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M46 74 V92 H174 V74" fill="none" stroke="#059669" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M46 74 V92 H174 V74" fill="none" stroke="#6ee7b7" stroke-width="2.6" stroke-dasharray="7 6" stroke-linecap="round" stroke-linejoin="round" class="bl-op-surge-wire" />
  <line x1="104" y1="21" x2="116" y2="35" stroke="#d97706" stroke-width="2.6" stroke-linecap="round" />
  <line x1="116" y1="21" x2="104" y2="35" stroke="#d97706" stroke-width="2.6" stroke-linecap="round" />
  <g>
    <rect x="30" y="42" width="32" height="36" rx="6" fill="#0f2942" stroke="#059669" stroke-width="2" />
    <rect x="40" y="50" width="12" height="20" rx="2" fill="#34d399" />
  </g>
  <g class="bl-op-lit-booth">
    <rect x="158" y="44" width="32" height="34" rx="6" fill="#ecfdf5" stroke="#059669" stroke-width="2" />
    <path d="M156 46 L161 36 H187 L192 46 Z" fill="#ef5a52" stroke="#065f46" stroke-width="1.4" stroke-linejoin="round" />
    <rect x="167" y="55" width="14" height="10" rx="2" fill="#10b981" />
  </g>
</svg>`,
    }),
  ]),
});
