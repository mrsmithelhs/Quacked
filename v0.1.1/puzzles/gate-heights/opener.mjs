function buildScene1Svg(gridSize) {
  const n = gridSize;
  const gridLeft = 18;
  const gridTop = 16;
  const gridSpan = 106;
  const gap = 3;
  const cellW = (gridSpan - gap * (n - 1)) / n;
  const cellH = (88 - gap * (n - 1)) / n;

  const cells = [];
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      const x = (gridLeft + c * (cellW + gap)).toFixed(1);
      const y = (gridTop + r * (cellH + gap)).toFixed(1);
      const w = cellW.toFixed(1);
      const h = cellH.toFixed(1);
      if (r === 1 && c === 0) {
        const bw = (cellW * 0.62).toFixed(1);
        const bx = (Number(x) + (cellW - Number(bw)) / 2).toFixed(1);
        const bh = Math.max(5, cellH * 0.34).toFixed(1);
        const by = (Number(y) + cellH - Number(bh) - 2).toFixed(1);
        cells.push(
          `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3.5" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.3" />`,
          `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="1.2" fill="#0284c7" stroke="#0c4a6e" stroke-width="0.9" />`,
        );
      } else if (r === 1 && c === 1) {
        const bw = (cellW * 0.62).toFixed(1);
        const bx = (Number(x) + (cellW - Number(bw)) / 2).toFixed(1);
        const bh = Math.max(8, cellH * 0.56).toFixed(1);
        const by = (Number(y) + cellH - Number(bh) - 2).toFixed(1);
        cells.push(
          `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3.5" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.3" />`,
          `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="1.2" fill="#0ea5e9" stroke="#0c4a6e" stroke-width="0.9" />`,
        );
      } else if (r === 1 && c === 2) {
        const bw = (cellW * 0.62).toFixed(1);
        const bx = (Number(x) + (cellW - Number(bw)) / 2).toFixed(1);
        const bh = Math.max(10, cellH * 0.78).toFixed(1);
        const by = (Number(y) + cellH - Number(bh) - 2).toFixed(1);
        cells.push(
          `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3.5" fill="#e0f2fe" stroke="#0284c7" stroke-width="2" />`,
          `<g class="gh-op-tower-grow">`,
          `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="1.2" fill="#38bdf8" stroke="#0c4a6e" stroke-width="0.9" />`,
          `</g>`,
        );
      } else {
        cells.push(
          `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3.5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.1" stroke-dasharray="3 2" />`,
        );
      }
    }
  }

  const keyLeft = 142;
  const keySpan = 68;
  const keyGap = 3;
  const keyW = (keySpan - keyGap * (n - 1)) / n;
  const keys = [];
  for (let i = 0; i < n; i += 1) {
    const kx = (keyLeft + i * (keyW + keyGap)).toFixed(1);
    const isLast = i === n - 1;
    if (isLast) {
      keys.push(
        `<rect class="gh-op-key" x="${kx}" y="34" width="${keyW.toFixed(1)}" height="24" rx="4" fill="#0ea5e9" stroke="#0c4a6e" stroke-width="1.8" />`,
      );
    } else {
      keys.push(
        `<rect x="${kx}" y="34" width="${keyW.toFixed(1)}" height="24" rx="4" fill="#ffffff" stroke="#94a3b8" stroke-width="1.4" />`,
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#eef4fb" />
  <rect x="10" y="10" width="122" height="100" rx="8" fill="#ffffff" stroke="#94a3b8" stroke-width="1.6" />
  <g>${cells.join('')}</g>
  <g>${keys.join('')}<rect x="142" y="66" width="68" height="18" rx="6" fill="#0369a1" stroke="#075985" stroke-width="1.4" /></g>
</svg>`;
}

function buildScene2Svg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <rect x="0" y="0" width="220" height="120" rx="10" fill="#eef4fb" />
  <rect x="12" y="12" width="196" height="96" rx="8" fill="#ffffff" stroke="#94a3b8" stroke-width="1.6" />
  <line x1="112" y1="20" x2="112" y2="100" stroke="#cbd5e1" stroke-width="1.4" stroke-dasharray="4 3" />
  <g>
    <rect x="20" y="48" width="28" height="44" rx="4" fill="#f1f6fc" stroke="#94a3b8" stroke-width="1.6" />
    <rect x="25" y="70" width="18" height="18" rx="2" fill="#38bdf8" stroke="#0c4a6e" stroke-width="1.1" />
    <rect x="28" y="74" width="5" height="6" fill="#e0f2fe" />
    <rect x="35" y="74" width="5" height="6" fill="#e0f2fe" />
    <polyline class="gh-op-gate-pulse" points="68,61 54,68 68,75" fill="none" stroke="#0d9488" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" />
    <rect x="74" y="28" width="28" height="64" rx="4" fill="#ecfdf5" stroke="#059669" stroke-width="2.2" />
    <rect x="79" y="36" width="18" height="52" rx="2" fill="#34d399" stroke="#065f46" stroke-width="1.1" />
    <line x1="79" y1="53" x2="97" y2="53" stroke="#065f46" stroke-width="1.1" />
    <line x1="79" y1="70" x2="97" y2="70" stroke="#065f46" stroke-width="1.1" />
    <rect x="82" y="40" width="5" height="8" fill="#ecfdf5" />
    <rect x="89" y="40" width="5" height="8" fill="#ecfdf5" />
    <rect x="82" y="57" width="5" height="8" fill="#ecfdf5" />
    <rect x="89" y="57" width="5" height="8" fill="#ecfdf5" />
    <rect x="82" y="74" width="5" height="8" fill="#ecfdf5" />
    <rect x="89" y="74" width="5" height="8" fill="#ecfdf5" />
  </g>
  <g>
    <rect x="136" y="18" width="44" height="24" rx="4" fill="#f1f6fc" stroke="#94a3b8" stroke-width="1.6" />
    <rect x="145" y="25" width="26" height="13" rx="2" fill="#38bdf8" stroke="#0c4a6e" stroke-width="1.1" />
    <rect x="149" y="28" width="6" height="6" fill="#e0f2fe" />
    <rect x="161" y="28" width="6" height="6" fill="#e0f2fe" />
    <polyline class="gh-op-gate-pulse" points="149,57 158,47 167,57" fill="none" stroke="#0d9488" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" />
    <rect x="136" y="61" width="44" height="39" rx="4" fill="#ecfdf5" stroke="#059669" stroke-width="2.2" />
    <rect x="145" y="66" width="26" height="30" rx="2" fill="#34d399" stroke="#065f46" stroke-width="1.1" />
    <line x1="145" y1="76" x2="171" y2="76" stroke="#065f46" stroke-width="1.1" />
    <line x1="145" y1="86" x2="171" y2="86" stroke="#065f46" stroke-width="1.1" />
    <rect x="149" y="69" width="6" height="5" fill="#ecfdf5" />
    <rect x="161" y="69" width="6" height="5" fill="#ecfdf5" />
    <rect x="149" y="79" width="6" height="5" fill="#ecfdf5" />
    <rect x="161" y="79" width="6" height="5" fill="#ecfdf5" />
    <rect x="149" y="89" width="6" height="5" fill="#ecfdf5" />
    <rect x="161" y="89" width="6" height="5" fill="#ecfdf5" />
  </g>
</svg>`;
}

export function createOpener(packOrSize = null) {
  const rawSize = typeof packOrSize === 'number' ? packOrSize : packOrSize?.size;
  const size = Number.isInteger(rawSize) && rawSize >= 3 && rawSize <= 5 ? rawSize : null;
  const scene1Caption = size
    ? `Tap a square, then pick 1-${size} floors. No row or column repeats a height.`
    : 'Tap a square, then pick its floor height. No row or column repeats a height.';

  return Object.freeze({
    title: 'How to play Gate Heights',
    scenes: Object.freeze([
      Object.freeze({
        id: 'keypad-entry',
        caption: scene1Caption,
        svgMarkup: buildScene1Svg(size ?? 3),
      }),
      Object.freeze({
        id: 'gate-check',
        caption: 'The wide side of <, >, ^, or v always opens toward the taller building.',
        svgMarkup: buildScene2Svg(),
      }),
    ]),
  });
}

export const opener = createOpener(null);
