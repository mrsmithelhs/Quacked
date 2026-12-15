export const opener = Object.freeze({
  title: 'How to play Spoofed Radar',
  scenes: Object.freeze([
    Object.freeze({
      id: 'toggle-sweeps',
      caption: 'Each radar sensor scans a group of squares. Toggle sweeps to compare where honest sensors overlap.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#04131c" />
  <circle cx="110" cy="60" r="46" fill="#062330" stroke="#14b8a6" stroke-width="1.8" />
  <circle cx="110" cy="60" r="31" fill="none" stroke="#2dd4bf" stroke-opacity="0.32" stroke-width="1" />
  <circle cx="110" cy="60" r="16" fill="none" stroke="#2dd4bf" stroke-opacity="0.38" stroke-width="1" />
  <line x1="64" y1="60" x2="156" y2="60" stroke="#2dd4bf" stroke-opacity="0.25" stroke-width="1" />
  <line x1="110" y1="14" x2="110" y2="106" stroke="#2dd4bf" stroke-opacity="0.25" stroke-width="1" />
  <path d="M110 60 L77 27 A46 46 0 0 1 118 15 Z" fill="#22d3ee" fill-opacity="0.45" stroke="#67e8f9" stroke-width="1.2" class="sr-op-sweep-1" />
  <path d="M110 60 L152 41 A46 46 0 0 1 131 101 Z" fill="#34d399" fill-opacity="0.42" stroke="#6ee7b7" stroke-width="1.2" class="sr-op-sweep-2" />
  <path d="M110 60 L82 96 A46 46 0 0 1 65 50 Z" fill="#fbbf24" fill-opacity="0.38" stroke="#fcd34d" stroke-width="1.2" class="sr-op-sweep-3" />
  <circle cx="110" cy="60" r="9" fill="none" stroke="#67e8f9" stroke-width="2" class="sr-op-bullseye" />
  <circle cx="110" cy="60" r="4" fill="#a7f3d0" stroke="#ffffff" stroke-width="1.2" />
</svg>`,
    }),
    Object.freeze({
      id: 'flag-liar',
      caption: 'Compare limited sweeps to spot the liar(s). Flag each liar, pick the shared square, and lock.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#04131c" />
  <circle cx="92" cy="60" r="44" fill="#062330" stroke="#14b8a6" stroke-width="1.8" />
  <circle cx="92" cy="60" r="28" fill="none" stroke="#2dd4bf" stroke-opacity="0.3" stroke-width="1" />
  <rect x="78" y="46" width="28" height="28" rx="4" fill="#0d9488" fill-opacity="0.45" stroke="#5eead4" stroke-width="1.6" />
  <circle cx="92" cy="60" r="6" fill="#67e8f9" stroke="#ffffff" stroke-width="1.4" class="sr-op-lock-ring" />
  <path d="M92 60 L124 30 A44 44 0 0 1 135 55 Z" fill="#fb7185" fill-opacity="0.62" stroke="#fda4af" stroke-width="1.4" stroke-dasharray="4 2" class="sr-op-liar-wedge" />
  <g class="sr-op-liar-mark">
    <circle cx="168" cy="48" r="14" fill="#4c0519" stroke="#fb7185" stroke-width="1.8" />
    <path d="M162 42 L174 54 M174 42 L162 54" stroke="#fecdd3" stroke-width="2.4" stroke-linecap="round" />
  </g>
  <rect x="148" y="72" width="44" height="18" rx="6" fill="#0d9488" stroke="#5eead4" stroke-width="1.2" class="sr-op-lock-pill" />
  <path d="M163 81 L168 86 L178 76" fill="none" stroke="#f0fdfa" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="sr-op-lock-pill" />
</svg>`,
    }),
  ]),
});
