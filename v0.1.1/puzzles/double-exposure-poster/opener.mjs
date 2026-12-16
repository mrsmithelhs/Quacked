export const opener = Object.freeze({
  title: 'How to play Double-Exposure Poster',
  scenes: Object.freeze([
    Object.freeze({
      id: 'rotate-cancel',
      caption: 'Tap a plate to turn it — overlapping ink cancels clear.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#fdf8ef" />
  <rect x="20" y="24" width="72" height="72" rx="8" fill="#f6ead6" stroke="#d6c19e" stroke-width="1.5" />
  <rect x="28" y="32" width="24" height="24" rx="4" fill="#ec4899" fill-opacity="0.65" />
  <g class="dep-op-turn-plate">
    <rect x="28" y="64" width="24" height="24" rx="4" fill="#06b6d4" fill-opacity="0.65" />
    <rect x="60" y="64" width="24" height="24" rx="4" fill="#06b6d4" fill-opacity="0.65" />
  </g>
  <rect x="28" y="32" width="24" height="24" rx="4" fill="#fdf8ef" stroke="#9a6b3b" stroke-width="1.6" stroke-dasharray="3 2" class="dep-op-cancel-flash" />
  <rect x="114" y="36" width="88" height="48" rx="10" fill="#fffdf8" stroke="#bfa682" stroke-width="1.5" />
  <rect x="124" y="47" width="24" height="24" rx="4" fill="#06b6d4" fill-opacity="0.82" />
  <path d="M164 53 A8 8 0 1 1 158 64" fill="none" stroke="#172554" stroke-width="2.2" stroke-linecap="round" />
  <polygon points="164,49 169,55 161,57" fill="#172554" />
  <circle cx="158" cy="60" r="10" fill="none" stroke="#0f62fe" stroke-width="2" class="dep-op-tap-pulse" />
</svg>`,
    }),
    Object.freeze({
      id: 'match-develop',
      caption: 'Match the Goal Poster pattern to develop your print.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#fdf8ef" />
  <rect x="22" y="22" width="74" height="74" rx="8" fill="#fffdf8" stroke="#d8c9b0" stroke-width="1.5" />
  <rect x="32" y="32" width="23" height="23" rx="4" fill="#172554" />
  <rect x="63" y="63" width="23" height="23" rx="4" fill="#172554" />
  <rect x="124" y="22" width="74" height="74" rx="8" fill="#fdf6e7" stroke="#d6c19e" stroke-width="1.5" class="dep-op-table-glow" />
  <rect x="134" y="32" width="23" height="23" rx="4" fill="#06b6d4" fill-opacity="0.78" class="dep-op-match-a" />
  <rect x="165" y="63" width="23" height="23" rx="4" fill="#ec4899" fill-opacity="0.78" class="dep-op-match-b" />
  <rect x="124" y="22" width="22" height="74" rx="4" fill="#fef3c7" fill-opacity="0.65" class="dep-op-sweep" />
  <path d="M101 59 H117 M112 54 L117 59 L112 64" fill="none" stroke="#047857" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
</svg>`,
    }),
  ]),
});
