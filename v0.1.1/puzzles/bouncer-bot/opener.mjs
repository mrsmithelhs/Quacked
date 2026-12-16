export const opener = Object.freeze({
  title: 'How to play Bouncer Bot',
  scenes: Object.freeze([
    Object.freeze({
      id: 'probe-cross',
      caption: 'Test new passcodes to rule out policies that disagree with the verdict.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#161b26" />
  <rect x="18" y="16" width="118" height="28" rx="6" fill="#0f172a" stroke="#475569" stroke-width="1.4" />
  <rect x="26" y="26" width="68" height="8" rx="3" fill="#e2e8f0" />
  <rect x="20" y="20" width="18" height="20" rx="4" fill="#38bdf8" fill-opacity="0.35" class="bb-op-scan-beam" />
  <rect x="146" y="16" width="56" height="28" rx="6" fill="#064e3b" stroke="#10b981" stroke-width="1.6" class="bb-op-verdict" />
  <path d="M164 30 L171 36 L184 24" fill="none" stroke="#6ee7b7" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
  <rect x="18" y="56" width="88" height="46" rx="7" fill="#232a3b" stroke="#475569" stroke-width="1.4" class="bb-op-card-out" />
  <path d="M30 70 L94 88 M94 70 L30 88" stroke="#f43f5e" stroke-width="2.4" stroke-linecap="round" class="bb-op-cross" />
  <rect x="114" y="56" width="88" height="46" rx="7" fill="#232a3b" stroke="#10b981" stroke-width="1.6" />
  <rect x="126" y="75" width="62" height="8" rx="3" fill="#a7f3d0" />
</svg>`,
    }),
    Object.freeze({
      id: 'choose-unlock',
      caption: 'Narrow down the rules in as few tests as possible, then choose the right one.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="8" fill="#161b26" />
  <rect x="18" y="20" width="84" height="44" rx="7" fill="#141923" stroke="#334155" stroke-width="1.2" opacity="0.45" />
  <rect x="114" y="20" width="88" height="44" rx="7" fill="#2f281d" stroke="#f59e0b" stroke-width="2" class="bb-op-win-card" />
  <rect x="126" y="38" width="62" height="8" rx="3" fill="#fde68a" />
  <rect x="46" y="78" width="128" height="26" rx="8" fill="#047857" stroke="#34d399" stroke-width="1.5" class="bb-op-choose-btn" />
  <path d="M98 91 L106 97 L122 84" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
</svg>`,
    }),
  ]),
});
