const SCENE_1_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#eef8fd" />
  <rect x="20" y="14" width="180" height="92" rx="10" fill="#462b1d" stroke="#23140c" stroke-width="2" />
  <rect x="28" y="21" width="164" height="78" rx="7" fill="#ccebf9" stroke="#7ec8e8" stroke-width="1.6" />
  <line x1="69" y1="21" x2="69" y2="99" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1" />
  <line x1="110" y1="21" x2="110" y2="99" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1" />
  <line x1="151" y1="21" x2="151" y2="99" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1" />
  <line x1="28" y1="60" x2="192" y2="60" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1" />
  <line x1="50" y1="41" x2="128" y2="41" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity="0.85" class="ic-op-trail" />
  <circle cx="151" cy="41" r="10" fill="#ef4444" stroke="#7f1d1d" stroke-width="2" class="ic-op-peg" />
  <circle cx="148" cy="38" r="3" fill="#fecaca" />
  <g class="ic-op-mug">
    <rect x="38" y="30" width="20" height="20" rx="4" fill="#1e3a5f" stroke="#0f172a" stroke-width="1.8" />
    <path d="M58 34 C64 34 64 45 58 45" fill="none" stroke="#1e3a5f" stroke-width="2.4" />
    <ellipse cx="48" cy="31" rx="8" ry="2.6" fill="#d9a16c" />
  </g>
</svg>`;

const SCENE_2_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#eef8fd" />
  <rect x="20" y="14" width="180" height="92" rx="10" fill="#462b1d" stroke="#23140c" stroke-width="2" />
  <rect x="28" y="21" width="164" height="78" rx="7" fill="#ccebf9" stroke="#7ec8e8" stroke-width="1.6" />
  <polygon points="86,28 89.2,35.6 97.4,36.2 91.2,41.4 93,49.4 86,45.2 79,49.4 80.8,41.4 74.6,36.2 82.8,35.6" fill="#fbbf24" stroke="#92400e" stroke-width="1.5" class="ic-op-star" />
  <circle cx="118" cy="40" r="9" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.8" />
  <circle cx="164" cy="78" r="14" fill="#6b4226" stroke="#fbbf24" stroke-width="2" stroke-dasharray="3 2" />
  <text x="164" y="81" text-anchor="middle" fill="#fef3c7" font-size="7.5" font-weight="800" font-family="monospace">MAT</text>
  <path d="M50 40 H84 V78 H152" fill="none" stroke="#0284c7" stroke-width="2.6" stroke-dasharray="5 3" stroke-linecap="round" />
  <circle cx="86" cy="40" r="16" fill="none" stroke="#f59e0b" stroke-width="2.2" class="ic-op-stop-ring" />
</svg>`;

export const opener = Object.freeze({
  title: 'How to play Ice Café Slide',
  scenes: Object.freeze([
    Object.freeze({
      id: 'peg-and-slide',
      caption: 'Tap open ice to drop coral stopper pegs, then tilt N/S/E/W to glide.',
      svgMarkup: SCENE_1_SVG,
    }),
    Object.freeze({
      id: 'stop-on-stars',
      caption: 'Come to a full stop on every star coaster before docking on the serving mat.',
      svgMarkup: SCENE_2_SVG,
    }),
  ]),
});
