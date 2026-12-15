export const opener = Object.freeze({
  title: 'How to play Backstage Switchboard',
  scenes: Object.freeze([
    Object.freeze({
      id: 'stray-door',
      caption: 'Flipping one switch opens a route door, yet often leaves an unwanted stray door ajar.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#0c0b14" />
  <rect x="14" y="10" width="192" height="100" rx="8" fill="#151424" stroke="#3d345c" stroke-width="1.4" />
  <rect x="34" y="18" width="44" height="24" rx="5" fill="#92400e" stroke="#fbbf24" stroke-width="1.5" />
  <rect x="52" y="21" width="16" height="10" rx="3" fill="#fef08a" />
  <rect x="92" y="18" width="44" height="24" rx="5" fill="#1e293b" stroke="#475569" stroke-width="1.2" />
  <rect x="148" y="18" width="44" height="24" rx="5" fill="#1e293b" stroke="#475569" stroke-width="1.2" />
  <path d="M56 42 V56 H42 V66" fill="none" stroke="#22d3ee" stroke-width="2.4" stroke-linecap="round" class="bs-op-pulse" />
  <path d="M56 42 V56 H110 V66" fill="none" stroke="#fb7185" stroke-width="2.4" stroke-linecap="round" class="bs-op-stray" />
  <rect x="26" y="66" width="32" height="34" rx="4" fill="#083344" stroke="#22d3ee" stroke-width="1.8" />
  <polygon points="33,68 51,68 55,100 29,100" fill="#22d3ee" opacity="0.45" class="bs-op-beam" />
  <rect x="94" y="66" width="32" height="34" rx="4" fill="#4c0519" stroke="#fb7185" stroke-width="1.8" class="bs-op-stray" />
  <line x1="102" y1="75" x2="118" y2="91" stroke="#fda4af" stroke-width="2.2" stroke-linecap="round" />
  <line x1="118" y1="75" x2="102" y2="91" stroke="#fda4af" stroke-width="2.2" stroke-linecap="round" />
  <rect x="162" y="66" width="32" height="34" rx="4" fill="#111827" stroke="#475569" stroke-width="1.4" />
  <circle cx="178" cy="83" r="3" fill="#64748b" />
</svg>`,
    }),
    Object.freeze({
      id: 'cancel-shut',
      caption: 'Add switches until strays cancel shut, leaving only one clean route open.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#0c0b14" />
  <rect x="14" y="10" width="192" height="100" rx="8" fill="#151424" stroke="#3d345c" stroke-width="1.4" />
  <rect x="34" y="18" width="44" height="24" rx="5" fill="#92400e" stroke="#fbbf24" stroke-width="1.5" />
  <rect x="52" y="21" width="16" height="10" rx="3" fill="#fef08a" />
  <rect x="92" y="18" width="44" height="24" rx="5" fill="#92400e" stroke="#fbbf24" stroke-width="1.5" />
  <rect x="110" y="21" width="16" height="10" rx="3" fill="#fef08a" />
  <rect x="148" y="18" width="44" height="24" rx="5" fill="#1e293b" stroke="#475569" stroke-width="1.2" />
  <path d="M56 42 V54 H42 V66" fill="none" stroke="#22d3ee" stroke-width="2.4" stroke-linecap="round" class="bs-op-pulse" />
  <path d="M56 42 V52 H105 V66" fill="none" stroke="#fbbf24" stroke-width="2" stroke-dasharray="4 3" class="bs-op-cancel" />
  <path d="M114 42 V52 H115 V66" fill="none" stroke="#fbbf24" stroke-width="2" stroke-dasharray="4 3" class="bs-op-cancel" />
  <path d="M114 42 V56 H178 V66" fill="none" stroke="#22d3ee" stroke-width="2.4" stroke-linecap="round" class="bs-op-pulse" />
  <rect x="26" y="66" width="32" height="34" rx="4" fill="#083344" stroke="#34d399" stroke-width="1.8" />
  <polygon points="33,68 51,68 55,100 29,100" fill="#22d3ee" opacity="0.65" class="bs-op-beam" />
  <rect x="94" y="66" width="32" height="34" rx="4" fill="#1e293b" stroke="#fbbf24" stroke-width="1.6" />
  <circle cx="110" cy="83" r="6" fill="none" stroke="#fde68a" stroke-width="1.8" class="bs-op-cancel" />
  <line x1="105" y1="83" x2="115" y2="83" stroke="#fde68a" stroke-width="1.8" stroke-linecap="round" class="bs-op-cancel" />
  <rect x="162" y="66" width="32" height="34" rx="4" fill="#083344" stroke="#34d399" stroke-width="1.8" />
  <polygon points="169,68 187,68 191,100 165,100" fill="#22d3ee" opacity="0.65" class="bs-op-beam" />
</svg>`,
    }),
  ]),
});
