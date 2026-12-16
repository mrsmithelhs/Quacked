export const opener = Object.freeze({
  title: 'How to play Laser Push',
  scenes: Object.freeze([
    Object.freeze({
      id: 'shield-push',
      caption: 'Push angled glass mirrors into live laser beams to redirect light and shield your path.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#071021" />
  <rect x="16" y="14" width="188" height="92" rx="8" fill="#0c1933" stroke="#24406e" stroke-width="1.5" />
  <line x1="63" y1="14" x2="63" y2="106" stroke="#1b3158" stroke-width="1" />
  <line x1="110" y1="14" x2="110" y2="106" stroke="#1b3158" stroke-width="1" />
  <line x1="157" y1="14" x2="157" y2="106" stroke="#1b3158" stroke-width="1" />
  <line x1="16" y1="45" x2="204" y2="45" stroke="#1b3158" stroke-width="1" />
  <line x1="16" y1="75" x2="204" y2="75" stroke="#1b3158" stroke-width="1" />
  <rect x="122" y="18" width="22" height="18" rx="4" fill="#0e7490" stroke="#67e8f9" stroke-width="1.4" />
  <polygon points="129,36 137,36 133,42" fill="#22d3ee" />
  <line x1="133" y1="42" x2="133" y2="60" stroke="#22d3ee" stroke-width="5" opacity="0.28" />
  <line x1="133" y1="42" x2="133" y2="60" stroke="#67e8f9" stroke-width="2.2" class="lp-op-beam-in" />
  <line x1="133" y1="60" x2="196" y2="60" stroke="#22d3ee" stroke-width="5" opacity="0.25" class="lp-op-beam-out" />
  <line x1="133" y1="60" x2="196" y2="60" stroke="#67e8f9" stroke-width="2.2" class="lp-op-beam-out" />
  <circle cx="133" cy="60" r="4.5" fill="#e0f2fe" class="lp-op-spark" />
  <g class="lp-op-mirror-slide">
    <rect x="116" y="49" width="34" height="22" rx="4" fill="#10294a" stroke="#38bdf8" stroke-width="1.4" />
    <line x1="123" y1="53" x2="143" y2="67" stroke="#e0f2fe" stroke-width="4" stroke-linecap="round" />
    <line x1="123" y1="53" x2="143" y2="67" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round" />
  </g>
  <g class="lp-op-drone-push">
    <circle cx="86" cy="60" r="11" fill="#1d4ed8" stroke="#93c5fd" stroke-width="1.8" />
    <circle cx="88" cy="60" r="4.5" fill="#67e8f9" />
    <path d="M52 60 L69 60 M64 55 L70 60 L64 65" fill="none" stroke="#93c5fd" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
  </g>
  <path d="M133 78 L133 98" fill="none" stroke="#34d399" stroke-width="2" stroke-dasharray="4 3" class="lp-op-safe-lane" />
  <circle cx="133" cy="94" r="3" fill="#34d399" class="lp-op-safe-lane" />
</svg>`,
    }),
    Object.freeze({
      id: 'power-gate',
      caption: 'Aim the bent beam onto a golden receiver pad to unlock its energy gate and exit.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#071021" />
  <rect x="16" y="14" width="188" height="92" rx="8" fill="#0c1933" stroke="#24406e" stroke-width="1.5" />
  <line x1="63" y1="14" x2="63" y2="106" stroke="#1b3158" stroke-width="1" />
  <line x1="110" y1="14" x2="110" y2="106" stroke="#1b3158" stroke-width="1" />
  <line x1="157" y1="14" x2="157" y2="106" stroke="#1b3158" stroke-width="1" />
  <line x1="16" y1="45" x2="204" y2="45" stroke="#1b3158" stroke-width="1" />
  <line x1="16" y1="75" x2="204" y2="75" stroke="#1b3158" stroke-width="1" />
  <polyline points="40,30 86,30 86,60 133,60" fill="none" stroke="#22d3ee" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity="0.28" class="lp-op-beam-charge" />
  <polyline points="40,30 86,30 86,60 133,60" fill="none" stroke="#67e8f9" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="lp-op-beam-charge" />
  <rect x="120" y="48" width="26" height="24" rx="5" fill="#451a03" stroke="#fbbf24" stroke-width="1.6" class="lp-op-pad-glow" />
  <polygon points="135,51 128,60 133,60 130,69 139,59 134,59" fill="#fde047" class="lp-op-pad-glow" />
  <g class="lp-op-gate-open">
    <rect x="118" y="79" width="30" height="20" rx="4" fill="#064e3b" stroke="#34d399" stroke-width="1.5" stroke-dasharray="4 3" />
    <line x1="124" y1="89" x2="142" y2="89" stroke="#6ee7b7" stroke-width="1.8" stroke-linecap="round" />
  </g>
  <g class="lp-op-exit-pulse">
    <circle cx="180" cy="89" r="13" fill="#064e3b" stroke="#34d399" stroke-width="2" />
    <circle cx="180" cy="89" r="7" fill="#6ee7b7" opacity="0.55" />
  </g>
  <path d="M100 89 L161 89 M156 84 L162 89 L156 94" fill="none" stroke="#6ee7b7" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
</svg>`,
    }),
  ]),
});
