const SCENE_1_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#f0f9ff" />
  <rect x="18" y="14" width="124" height="92" rx="8" fill="#1e2d3d" stroke="#0f172a" stroke-width="2" />
  <polygon points="24,20 76,20 66,58 24,54" fill="#14b8a6" stroke="#1e2d3d" stroke-width="3" />
  <polygon points="76,20 136,20 136,56 66,58" fill="#f59e0b" stroke="#1e2d3d" stroke-width="3" class="pf-op-merge-pane" />
  <polygon points="24,54 66,58 58,100 24,100" fill="#f43f5e" stroke="#1e2d3d" stroke-width="3" />
  <polygon points="66,58 136,56 136,100 58,100" fill="#3b82f6" stroke="#1e2d3d" stroke-width="3" />
  <circle cx="48" cy="39" r="8" fill="#0f172a" stroke="#fde047" stroke-width="1.8" />
  <polygon points="48,33 49.7,37.3 54,39 49.7,40.7 48,45 46.3,40.7 42,39 46.3,37.3" fill="#fde047" />
  <line x1="76" y1="22" x2="66" y2="56" stroke="#fef08a" stroke-width="3.2" stroke-linecap="round" class="pf-op-seam-flash" />
  <rect x="156" y="22" width="46" height="22" rx="6" fill="#f59e0b" stroke="#1e2d3d" stroke-width="2" class="pf-op-swatch-pulse" />
  <circle cx="171" cy="33" r="2.2" fill="#fef3c7" />
  <circle cx="187" cy="33" r="2.2" fill="#fef3c7" />
  <rect x="156" y="51" width="46" height="22" rx="6" fill="#f43f5e" stroke="#1e2d3d" stroke-width="1.6" />
  <circle cx="179" cy="62" r="5" fill="none" stroke="#ffe4e6" stroke-width="1.5" />
  <rect x="156" y="80" width="46" height="22" rx="6" fill="#3b82f6" stroke="#1e2d3d" stroke-width="1.6" />
  <path d="M179 86 V96 M174 91 H184" stroke="#dbeafe" stroke-width="1.8" stroke-linecap="round" />
</svg>`;

const SCENE_2_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#f0f9ff" />
  <rect x="26" y="14" width="168" height="92" rx="8" fill="#1e2d3d" stroke="#0f172a" stroke-width="2" />
  <polygon points="32,20 82,20 76,100 32,100" fill="#14b8a6" stroke="#1e2d3d" stroke-width="3" />
  <polygon points="82,20 126,20 122,58 79,56" fill="#f43f5e" stroke="#fde047" stroke-width="2.6" class="pf-op-bridge-pane" />
  <polygon points="79,56 122,58 124,100 76,100" fill="#3b82f6" stroke="#1e2d3d" stroke-width="3" />
  <polygon points="126,20 188,20 188,62 122,58" fill="#f59e0b" stroke="#1e2d3d" stroke-width="3" />
  <polygon points="122,58 188,62 188,100 124,100" fill="#7c3aed" stroke="#1e2d3d" stroke-width="3" />
  <path d="M64 42 Q102 34 152 40" fill="none" stroke="#fef08a" stroke-width="2.6" stroke-dasharray="4 3" stroke-linecap="round" class="pf-op-bridge-arc" />
  <polygon points="150,35 159,41 149,45" fill="#fef08a" />
  <circle cx="54" cy="58" r="7" fill="#0f172a" stroke="#fde047" stroke-width="1.6" />
  <polygon points="54,53 55.4,56.6 59,58 55.4,59.4 54,63 52.6,59.4 49,58 52.6,56.6" fill="#fde047" />
</svg>`;

export const opener = Object.freeze({
  title: 'How to play Pane Flood',
  scenes: Object.freeze([
    Object.freeze({
      id: 'flood-outward',
      caption: 'Pick a swatch or bordering pane to fuse matching glass outward from the star.',
      svgMarkup: SCENE_1_SVG,
    }),
    Object.freeze({
      id: 'bridge-shards',
      caption: 'Flood narrow bridge shards first to reach distant wings and finish on Par.',
      svgMarkup: SCENE_2_SVG,
    }),
  ]),
});
