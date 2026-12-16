export const opener = Object.freeze({
  title: 'How to play Pneumatic Pod Post',
  scenes: Object.freeze([
    Object.freeze({
      id: 'flip-the-gate',
      caption: 'Tap a flipper to aim it. Each passing pod switches the gate the other way.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#eef3f6" />
  <rect x="12" y="12" width="196" height="96" rx="8" fill="#ffffff" stroke="#94a3b8" stroke-width="1.6" />
  <path d="M110 14 V44 M110 44 C110 56 88 56 80 66 V92 M110 44 C110 56 132 56 140 66 V92" fill="none" stroke="#8f5a2b" stroke-width="7" stroke-linecap="round" />
  <path d="M110 14 V44 M110 44 C110 56 88 56 80 66 V92 M110 44 C110 56 132 56 140 66 V92" fill="none" stroke="#d08a4a" stroke-width="3.6" stroke-linecap="round" />
  <circle class="ppp-op-tap" cx="110" cy="58" r="18" fill="none" stroke="#2e8f86" stroke-width="2" stroke-dasharray="4 3" />
  <g class="ppp-op-flipper">
    <rect x="94" y="54.5" width="32" height="7" rx="3.5" fill="#2e8f86" stroke="#1f5f5a" stroke-width="1.4" />
  </g>
  <g class="ppp-op-pod">
    <circle cx="110" cy="26" r="7" fill="#f7f2e6" stroke="#b0703c" stroke-width="2.2" />
    <circle cx="110" cy="26" r="2.4" fill="#b0703c" />
  </g>
  <path d="M70 92 h20 l-2.4 10 h-15.2 z" fill="#fdfaf2" stroke="#b0703c" stroke-width="2" stroke-linejoin="round" />
  <path d="M130 92 h20 l-2.4 10 h-15.2 z" fill="#fdfaf2" stroke="#b0703c" stroke-width="2" stroke-linejoin="round" />
</svg>`,
    }),
    Object.freeze({
      id: 'match-bins-and-photo',
      caption: 'Match the bin counts and visible photo arrows to win the run.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#eef3f6" />
  <rect x="12" y="12" width="196" height="96" rx="8" fill="#ffffff" stroke="#94a3b8" stroke-width="1.6" />
  <g class="ppp-op-bins">
    <path d="M34 44 h30 l-3 22 h-24 z" fill="#fdfaf2" stroke="#2e8f86" stroke-width="2.2" stroke-linejoin="round" />
    <path d="M72 44 h30 l-3 22 h-24 z" fill="#fdfaf2" stroke="#2e8f86" stroke-width="2.2" stroke-linejoin="round" />
    <circle cx="44" cy="36" r="5" fill="#f7f2e6" stroke="#b0703c" stroke-width="1.8" />
    <circle cx="56" cy="36" r="5" fill="#f7f2e6" stroke="#b0703c" stroke-width="1.8" />
    <circle cx="87" cy="36" r="5" fill="#f7f2e6" stroke="#b0703c" stroke-width="1.8" />
    <rect x="34" y="72" width="30" height="10" rx="5" fill="#d1fae5" stroke="#2e8f86" stroke-width="1.4" />
    <rect x="72" y="72" width="30" height="10" rx="5" fill="#d1fae5" stroke="#2e8f86" stroke-width="1.4" />
  </g>
  <rect x="118" y="26" width="76" height="68" rx="6" fill="#f7f2e6" stroke="#1f5f5a" stroke-width="2" stroke-dasharray="4 3" />
  <g class="ppp-op-photo-match">
    <rect x="126" y="36" width="26" height="20" rx="4" fill="#ffffff" stroke="#2e8f86" stroke-width="1.6" />
    <polygon points="143,41 134,46 143,51" fill="#1f5f5a" />
    <rect x="158" y="36" width="26" height="20" rx="4" fill="#ffffff" stroke="#2e8f86" stroke-width="1.6" />
    <polygon points="167,41 176,46 167,51" fill="#1f5f5a" />
    <rect x="126" y="64" width="26" height="20" rx="4" fill="#eef3f6" stroke="#94a3b8" stroke-width="1.4" stroke-dasharray="3 2" />
    <circle cx="139" cy="74" r="3" fill="#64748b" />
    <rect x="158" y="64" width="26" height="20" rx="4" fill="#ffffff" stroke="#2e8f86" stroke-width="1.6" />
    <polygon points="175,69 166,74 175,79" fill="#1f5f5a" />
  </g>
</svg>`,
    }),
  ]),
});
