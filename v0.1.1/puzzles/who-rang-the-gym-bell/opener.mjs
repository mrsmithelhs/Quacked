export const opener = Object.freeze({
  title: 'How to play Who Rang the Gym Bell?',
  scenes: Object.freeze([
    Object.freeze({
      id: 'ping-and-reveal',
      caption: 'Tap a dark tile to send a sonar ping. Reflections reveal hidden sound-blocking barriers.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <defs>
    <clipPath id="wrgb-op1-clip">
      <rect x="14" y="12" width="192" height="96" rx="8" />
    </clipPath>
  </defs>
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#0f172a" />
  <rect x="14" y="12" width="192" height="96" rx="8" fill="#1e293b" stroke="#475569" stroke-width="2" />
  <line x1="62" y1="12" x2="62" y2="108" stroke="#334155" stroke-width="1.2" />
  <line x1="110" y1="12" x2="110" y2="108" stroke="#334155" stroke-width="1.2" />
  <line x1="158" y1="12" x2="158" y2="108" stroke="#334155" stroke-width="1.2" />
  <line x1="14" y1="44" x2="206" y2="44" stroke="#334155" stroke-width="1.2" />
  <line x1="14" y1="76" x2="206" y2="76" stroke="#334155" stroke-width="1.2" />
  <g clip-path="url(#wrgb-op1-clip)">
    <circle cx="86" cy="60" r="16" fill="none" stroke="#38bdf8" stroke-width="2.2" class="wrgb-op-wave-1" />
    <circle cx="86" cy="60" r="30" fill="none" stroke="#2dd4bf" stroke-width="1.8" stroke-dasharray="5 4" class="wrgb-op-wave-2" />
    <path d="M128 42 A18 18 0 0 0 128 78" fill="none" stroke="#f59e0b" stroke-width="2.6" stroke-linecap="round" class="wrgb-op-bounce" />
  </g>
  <g class="wrgb-op-wall-reveal">
    <rect x="134" y="34" width="22" height="52" rx="4" fill="#475569" stroke="#f59e0b" stroke-width="2" />
    <line x1="139" y1="44" x2="151" y2="44" stroke="#cbd5e1" stroke-width="1.6" />
    <line x1="139" y1="54" x2="151" y2="54" stroke="#cbd5e1" stroke-width="1.6" />
    <line x1="139" y1="64" x2="151" y2="64" stroke="#cbd5e1" stroke-width="1.6" />
    <line x1="139" y1="74" x2="151" y2="74" stroke="#cbd5e1" stroke-width="1.6" />
  </g>
  <g class="wrgb-op-bell">
    <circle cx="86" cy="60" r="10" fill="#fef3c7" stroke="#f59e0b" stroke-width="2" />
    <circle cx="86" cy="60" r="4" fill="#0f766e" />
  </g>
</svg>`,
    }),
    Object.freeze({
      id: 'detour-and-lock',
      caption: 'Sound detours orthogonally around revealed walls. Match every mic tick, then lock the source.',
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#0f172a" />
  <rect x="14" y="12" width="192" height="96" rx="8" fill="#1e293b" stroke="#475569" stroke-width="2" />
  <line x1="62" y1="12" x2="62" y2="108" stroke="#334155" stroke-width="1.2" />
  <line x1="110" y1="12" x2="110" y2="108" stroke="#334155" stroke-width="1.2" />
  <line x1="158" y1="12" x2="158" y2="108" stroke="#334155" stroke-width="1.2" />
  <line x1="14" y1="44" x2="206" y2="44" stroke="#334155" stroke-width="1.2" />
  <line x1="14" y1="76" x2="206" y2="76" stroke="#334155" stroke-width="1.2" />
  <rect x="64" y="46" width="92" height="18" rx="4" fill="#475569" stroke="#f59e0b" stroke-width="1.8" />
  <line x1="72" y1="52" x2="148" y2="52" stroke="#cbd5e1" stroke-width="1.4" />
  <line x1="72" y1="58" x2="148" y2="58" stroke="#cbd5e1" stroke-width="1.4" />
  <path d="M110 92 H38 V28" fill="none" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="square" stroke-linejoin="miter" stroke-dasharray="6 4" class="wrgb-op-bend-path" />
  <path d="M110 92 H182 V28" fill="none" stroke="#2dd4bf" stroke-width="2.8" stroke-linecap="square" stroke-linejoin="miter" stroke-dasharray="6 4" class="wrgb-op-bend-path" />
  <circle cx="110" cy="92" r="8" fill="#f59e0b" stroke="#fef3c7" stroke-width="1.8" />
  <g class="wrgb-op-mic-a">
    <circle cx="38" cy="28" r="11" fill="#0f5c54" stroke="#ffffff" stroke-width="1.6" />
    <rect x="35" y="22" width="6" height="9" rx="3" fill="#fef3c7" />
    <path d="M33 28 C33 32 43 32 43 28" fill="none" stroke="#fef3c7" stroke-width="1.4" stroke-linecap="round" />
  </g>
  <g class="wrgb-op-mic-b">
    <circle cx="182" cy="28" r="11" fill="#0f5c54" stroke="#ffffff" stroke-width="1.6" />
    <rect x="179" y="22" width="6" height="9" rx="3" fill="#fef3c7" />
    <path d="M177 28 C177 32 187 32 187 28" fill="none" stroke="#fef3c7" stroke-width="1.4" stroke-linecap="round" />
  </g>
</svg>`,
    }),
  ]),
});
