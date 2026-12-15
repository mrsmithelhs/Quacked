export const opener = Object.freeze({
  title: 'How to play Blur the Survey',
  scenes: Object.freeze([
    Object.freeze({
      id: 'tap-blur',
      caption: 'Tap column headers to advance blur levels; each header shows its next level and cost.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#f4f9ff" />
  <rect x="14" y="14" width="192" height="92" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5" />
  <rect x="22" y="20" width="54" height="22" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1" />
  <rect x="82" y="20" width="58" height="22" rx="5" fill="#dbeafe" stroke="#0284c7" stroke-width="1.8" class="bts-op-col-header" />
  <rect x="146" y="20" width="52" height="22" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1" />
  <circle cx="111" cy="31" r="9" fill="none" stroke="#0f62fe" stroke-width="2" class="bts-op-tap-pulse" />
  <line x1="30" y1="31" x2="66" y2="31" stroke="#334155" stroke-width="2.5" stroke-linecap="round" />
  <line x1="92" y1="31" x2="130" y2="31" stroke="#0369a1" stroke-width="2.5" stroke-linecap="round" />
  <line x1="154" y1="31" x2="188" y2="31" stroke="#334155" stroke-width="2.5" stroke-linecap="round" />
  <line x1="30" y1="56" x2="64" y2="56" stroke="#64748b" stroke-width="3" stroke-linecap="round" />
  <line x1="30" y1="74" x2="64" y2="74" stroke="#64748b" stroke-width="3" stroke-linecap="round" />
  <line x1="30" y1="92" x2="64" y2="92" stroke="#64748b" stroke-width="3" stroke-linecap="round" />
  <line x1="92" y1="56" x2="128" y2="56" stroke="#0284c7" stroke-width="3" stroke-linecap="round" />
  <line x1="92" y1="74" x2="128" y2="74" stroke="#0284c7" stroke-width="3" stroke-linecap="round" />
  <line x1="92" y1="92" x2="128" y2="92" stroke="#0284c7" stroke-width="3" stroke-linecap="round" />
  <line x1="156" y1="56" x2="188" y2="56" stroke="#64748b" stroke-width="3" stroke-linecap="round" />
  <line x1="156" y1="74" x2="188" y2="74" stroke="#64748b" stroke-width="3" stroke-linecap="round" />
  <line x1="156" y1="92" x2="188" y2="92" stroke="#64748b" stroke-width="3" stroke-linecap="round" />
  <rect x="82" y="46" width="58" height="54" rx="6" fill="#e0f2fe" fill-opacity="0.88" stroke="#0284c7" stroke-width="1.5" class="bts-op-frost-sweep" />
  <line x1="95" y1="56" x2="127" y2="56" stroke="#0369a1" stroke-width="3" stroke-dasharray="6 4" stroke-linecap="round" class="bts-op-frost-sweep" />
  <line x1="95" y1="74" x2="127" y2="74" stroke="#0369a1" stroke-width="3" stroke-dasharray="6 4" stroke-linecap="round" class="bts-op-frost-sweep" />
  <line x1="95" y1="92" x2="127" y2="92" stroke="#0369a1" stroke-width="3" stroke-dasharray="6 4" stroke-linecap="round" class="bts-op-frost-sweep" />
</svg>`,
    }),
    Object.freeze({
      id: 'twin-match',
      caption: 'Match every student row with a twin, then publish at the lowest blur cost.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#f4f9ff" />
  <rect x="14" y="14" width="192" height="92" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5" />
  <rect x="22" y="22" width="116" height="16" rx="4" fill="#ecfdf5" stroke="#10b981" stroke-width="1.2" />
  <rect x="22" y="42" width="116" height="16" rx="4" fill="#ecfdf5" stroke="#10b981" stroke-width="1.2" />
  <rect x="22" y="64" width="116" height="16" rx="4" fill="#eff6ff" stroke="#3b82f6" stroke-width="1.2" />
  <rect x="22" y="84" width="116" height="16" rx="4" fill="#eff6ff" stroke="#3b82f6" stroke-width="1.2" />
  <line x1="30" y1="30" x2="86" y2="30" stroke="#065f46" stroke-width="2.6" stroke-linecap="round" />
  <line x1="30" y1="50" x2="86" y2="50" stroke="#065f46" stroke-width="2.6" stroke-linecap="round" />
  <line x1="30" y1="72" x2="86" y2="72" stroke="#1e40af" stroke-width="2.6" stroke-linecap="round" />
  <line x1="30" y1="92" x2="86" y2="92" stroke="#1e40af" stroke-width="2.6" stroke-linecap="round" />
  <rect x="102" y="25" width="28" height="10" rx="5" fill="#10b981" class="bts-op-twin-badge" />
  <rect x="102" y="45" width="28" height="10" rx="5" fill="#10b981" class="bts-op-twin-badge" />
  <rect x="102" y="67" width="28" height="10" rx="5" fill="#3b82f6" class="bts-op-twin-badge" />
  <rect x="102" y="87" width="28" height="10" rx="5" fill="#3b82f6" class="bts-op-twin-badge" />
  <rect x="148" y="40" width="48" height="40" rx="9" fill="#047857" class="bts-op-publish-pill" />
  <path d="M161 60 L169 68 L183 52" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
</svg>`,
    }),
  ]),
});
