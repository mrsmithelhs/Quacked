import { iconSvg } from './icon.mjs';

const UI_STATE_BY_CONTAINER = new WeakMap();
const SVG_NS = 'http://www.w3.org/2000/svg';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const STEP_DEG = 360 / 26;
let emblemInstanceCounter = 0;

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      pendingAction: false,
      lastPackId: null,
      lastShapeKey: '',
      selectedTokenId: null,
      activeRing: 'inner',
      lastInnerUnlocked: false,
      localWarning: '',
      shiftFeedback: '',
      liveToggle: false,
      suppressNextClickUntil: 0,
      suppressClickTokenId: null,
      morphTimer: null,
      drag: null,
      windowPointerCleanup: null,
    };
    UI_STATE_BY_CONTAINER.set(container, state);
  }
  return state;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getLatestCtx(container, fallbackCtx) {
  return container.__ctCtx ?? fallbackCtx;
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function createEmblemSpan(svgMarkup, className) {
  const span = document.createElement('span');
  span.className = className;
  span.setAttribute('aria-hidden', 'true');
  if (typeof DOMParser !== 'undefined' && typeof svgMarkup === 'string') {
    const doc = new DOMParser().parseFromString(svgMarkup.trim(), 'image/svg+xml');
    const svgRoot = doc?.documentElement;
    if (
      svgRoot &&
      svgRoot.tagName.toLowerCase() === 'svg' &&
      !doc.querySelector('parsererror')
    ) {
      const idMap = new Map();
      const suffix = `-ct-i${++emblemInstanceCounter}`;
      for (const el of svgRoot.querySelectorAll('[id]')) {
        const oldId = el.getAttribute('id');
        if (!oldId) continue;
        const newId = `${oldId}${suffix}`;
        idMap.set(oldId, newId);
        el.setAttribute('id', newId);
      }
      if (idMap.size > 0) {
        for (const el of [svgRoot, ...svgRoot.querySelectorAll('*')]) {
          for (const attrName of ['fill', 'stroke', 'clip-path']) {
            const val = el.getAttribute(attrName);
            if (!val) continue;
            const m = /^url\(\s*(['"]?)#([a-zA-Z0-9_-]+)\1\s*\)$/i.exec(val.trim());
            if (m && idMap.has(m[2])) {
              el.setAttribute(attrName, `url(#${idMap.get(m[2])})`);
            }
          }
        }
      }
      span.append(document.importNode(svgRoot, true));
    }
  }
  return span;
}

function sectorPath(cx, cy, rInner, rOuter, startDeg, endDeg) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const a1 = toRad(startDeg);
  const a2 = toRad(endDeg);
  const x1 = cx + rOuter * Math.sin(a1);
  const y1 = cy - rOuter * Math.cos(a1);
  const x2 = cx + rOuter * Math.sin(a2);
  const y2 = cy - rOuter * Math.cos(a2);
  const x3 = cx + rInner * Math.sin(a2);
  const y3 = cy - rInner * Math.cos(a2);
  const x4 = cx + rInner * Math.sin(a1);
  const y4 = cy - rInner * Math.cos(a1);
  return [
    `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L ${x3.toFixed(2)} ${y3.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 0 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function createConcentricCipherWheelSvg(sectors) {
  const cx = 160;
  const cy = 160;
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 320 320',
    id: 'ct-wheel-svg',
    class: 'ct-wheel-svg',
    role: 'img',
    'aria-label': 'Concentric rotating A to Z cipher wheel',
  });

  // Base plate
  svg.append(
    svgEl('circle', {
      cx,
      cy,
      r: '156',
      fill: '#f7f0df',
      stroke: '#172554',
      'stroke-width': '2',
    }),
  );

  // 1. Static Outer Cipher Reference Ring (r = 122..153)
  const staticGroup = svgEl('g', { class: 'ct-wheel-static-ring' });
  for (let i = 0; i < 26; i += 1) {
    const midDeg = i * STEP_DEG;
    const startDeg = midDeg - STEP_DEG / 2;
    const endDeg = midDeg + STEP_DEG / 2;
    const ch = ALPHABET[i];

    const wedgeGroup = svgEl('g', {
      class: 'ct-wheel-wedge',
      tabindex: '0',
      role: 'button',
      'aria-label': `Cipher letter ${ch}`,
      'data-wheel-letter-idx': String(i),
      'data-wheel-letter': ch,
    });
    wedgeGroup.append(
      svgEl('path', {
        d: sectorPath(cx, cy, 122, 153, startDeg, endDeg),
        class: 'ct-wedge-bg',
        fill: i === 0 ? '#fde68a' : i % 2 === 0 ? '#fffdf8' : '#f3ead5',
        stroke: '#cbb996',
        'stroke-width': '0.9',
      }),
    );

    const rad = (midDeg * Math.PI) / 180;
    const tx = (cx + 137.5 * Math.sin(rad)).toFixed(2);
    const ty = (cy - 137.5 * Math.cos(rad)).toFixed(2);
    const label = svgEl('text', {
      x: tx,
      y: ty,
      transform: `rotate(${midDeg.toFixed(2)} ${tx} ${ty})`,
      class: 'ct-wheel-letter ct-wheel-letter-cipher',
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
    });
    label.textContent = ch;
    wedgeGroup.append(label);
    staticGroup.append(wedgeGroup);
  }
  svg.append(staticGroup);

  // 2. Outer Rotating Plaintext Ring (r = 88..120)
  const outerRing = svgEl('g', {
    id: 'ct-wheel-outer-ring',
    class: 'ct-wheel-ring ct-wheel-outer-ring',
  });
  outerRing.append(
    svgEl('circle', {
      cx,
      cy,
      r: '120',
      fill: '#fef3c7',
      stroke: '#92400e',
      'stroke-width': '1.6',
    }),
  );
  for (let i = 0; i < 26; i += 1) {
    const midDeg = i * STEP_DEG;
    const startDeg = midDeg - STEP_DEG / 2;
    const endDeg = midDeg + STEP_DEG / 2;
    const ch = ALPHABET[i];
    outerRing.append(
      svgEl('path', {
        d: sectorPath(cx, cy, 88, 120, startDeg, endDeg),
        fill: i === 0 ? '#f59e0b' : i % 2 === 0 ? '#fffbeb' : '#fef3c7',
        stroke: '#d9b574',
        'stroke-width': '0.8',
      }),
    );
    const rad = (midDeg * Math.PI) / 180;
    const tx = (cx + 104 * Math.sin(rad)).toFixed(2);
    const ty = (cy - 104 * Math.cos(rad)).toFixed(2);
    const label = svgEl('text', {
      x: tx,
      y: ty,
      transform: `rotate(${midDeg.toFixed(2)} ${tx} ${ty})`,
      class: i === 0 ? 'ct-wheel-letter ct-wheel-letter-anchor' : 'ct-wheel-letter ct-wheel-letter-outer',
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
    });
    label.textContent = ch;
    outerRing.append(label);
  }
  // Sector offset dots on outer ring perimeter
  const accentHex = { teal: '#0f766e', amber: '#b45309', cobalt: '#1d4ed8', coral: '#b91c1c' };
  for (const sec of sectors) {
    const deg = sec.offset * STEP_DEG;
    const rad = (deg * Math.PI) / 180;
    const mx = (cx + 117.5 * Math.sin(rad)).toFixed(2);
    const my = (cy - 117.5 * Math.cos(rad)).toFixed(2);
    const dot = svgEl('circle', {
      cx: mx,
      cy: my,
      r: '3.4',
      class: 'ct-sector-dot',
      fill: accentHex[sec.accent] ?? '#172554',
      stroke: '#ffffff',
      'stroke-width': '1',
      role: 'img',
      'aria-label': `${sec.label}: Ring +${sec.offset} offset marker`,
    });
    const dotTitle = svgEl('title');
    dotTitle.textContent = `${sec.label}: Ring +${sec.offset} (adds +${sec.offset} to Outer Dial shift)`;
    dot.append(dotTitle);
    outerRing.append(dot);
  }
  svg.append(outerRing);

  // 3. Inner Rotating Plaintext Ring (r = 54..86)
  const innerRing = svgEl('g', {
    id: 'ct-wheel-inner-ring',
    class: 'ct-wheel-ring ct-wheel-inner-ring',
  });
  innerRing.append(
    svgEl('circle', {
      cx,
      cy,
      r: '86',
      fill: '#f0fdfa',
      stroke: '#0f766e',
      'stroke-width': '1.6',
    }),
  );
  for (let i = 0; i < 26; i += 1) {
    const midDeg = i * STEP_DEG;
    const startDeg = midDeg - STEP_DEG / 2;
    const endDeg = midDeg + STEP_DEG / 2;
    const ch = ALPHABET[i];
    innerRing.append(
      svgEl('path', {
        d: sectorPath(cx, cy, 54, 86, startDeg, endDeg),
        fill: i === 0 ? '#0f766e' : i % 2 === 0 ? '#ffffff' : '#e6fffa',
        stroke: '#99d5cd',
        'stroke-width': '0.8',
      }),
    );
    const rad = (midDeg * Math.PI) / 180;
    const tx = (cx + 70 * Math.sin(rad)).toFixed(2);
    const ty = (cy - 70 * Math.cos(rad)).toFixed(2);
    const label = svgEl('text', {
      x: tx,
      y: ty,
      transform: `rotate(${midDeg.toFixed(2)} ${tx} ${ty})`,
      class: i === 0 ? 'ct-wheel-letter ct-wheel-letter-anchor-inner' : 'ct-wheel-letter ct-wheel-letter-inner',
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
    });
    label.textContent = ch;
    innerRing.append(label);
  }
  svg.append(innerRing);

  // Fixed 12-o'clock reference pointer
  svg.append(
    svgEl('polygon', {
      points: '160,1 154,10 166,10',
      fill: '#172554',
    }),
  );

  // 4. Center Hub Readout
  const hub = svgEl('g', { class: 'ct-wheel-hub' });
  hub.append(
    svgEl('circle', {
      cx,
      cy,
      r: '52',
      fill: '#fffdf8',
      stroke: '#172554',
      'stroke-width': '2',
    }),
  );
  const hubTitle = svgEl('text', {
    id: 'ct-wheel-hub-title',
    x: cx,
    y: '136',
    class: 'ct-hub-title',
    'text-anchor': 'middle',
  });
  hubTitle.textContent = 'INNER KEY';

  const hubShift = svgEl('text', {
    id: 'ct-wheel-hub-shift',
    x: cx,
    y: '158',
    class: 'ct-hub-shift',
    'text-anchor': 'middle',
  });
  hubShift.textContent = '+0';

  const hubMap = svgEl('text', {
    id: 'ct-wheel-hub-map',
    x: cx,
    y: '177',
    class: 'ct-hub-map',
    'text-anchor': 'middle',
  });
  hubMap.textContent = 'A -> A';

  const hubGuide = svgEl('text', {
    id: 'ct-wheel-hub-guide',
    x: cx,
    y: '193',
    class: 'ct-hub-guide',
    'text-anchor': 'middle',
  });
  hubGuide.textContent = 'OUTER -> INNER';

  hub.append(hubTitle, hubShift, hubMap, hubGuide);
  svg.append(hub);

  return svg;
}

function accentMarker(accent) {
  if (accent === 'teal') return '◆';
  if (accent === 'amber') return '●';
  if (accent === 'cobalt') return '▲';
  return '■';
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#ct-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function createTokenButton(token, zoneKey) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = `ct-token-${token.id}`;
  btn.className = 'ct-token-btn';
  btn.dataset.action = 'select-token';
  btn.dataset.tokenId = token.id;
  btn.dataset.role = token.role;
  btn.dataset.zone = zoneKey;
  btn.dataset.trayIndex = zoneKey;
  btn.dataset.focusKey = `ct-token-${token.id}`;
  btn.setAttribute('aria-pressed', 'false');

  if (token.role === 'key') {
    const tag = document.createElement('span');
    tag.className = 'ct-token-role';
    tag.textContent = 'KEY';
    btn.append(tag);
  }

  const letters = document.createElement('span');
  letters.className = 'ct-token-letters';
  letters.textContent = token.text;

  const sub = document.createElement('span');
  sub.className = 'ct-token-cipher';
  sub.textContent = token.cipher;
  sub.hidden = zoneKey === 'pool' || token.text === token.cipher;

  btn.append(letters, sub);
  return btn;
}

function createRingControlCard(ring, labelText) {
  const card = document.createElement('div');
  card.id = ring === 'inner' ? 'ct-inner-wheel-controls' : 'ct-outer-wheel-controls';
  card.className = 'ct-ring-ctrl';
  card.dataset.ring = ring;

  const top = document.createElement('div');
  top.className = 'ct-ring-ctrl-top';

  const selectBtn = document.createElement('button');
  selectBtn.type = 'button';
  selectBtn.id = `ct-ring-focus-${ring}`;
  selectBtn.className = 'ct-ring-focus-btn';
  selectBtn.dataset.action = 'focus-ring';
  selectBtn.dataset.ring = ring;
  selectBtn.dataset.focusKey = `ct-ring-focus-${ring}`;
  selectBtn.textContent = labelText;

  const badge = document.createElement('span');
  badge.className = 'ct-ring-state-pill';
  badge.id = `ct-ring-pill-${ring}`;

  top.append(selectBtn, badge);

  const dialRow = document.createElement('div');
  dialRow.className = 'ct-dial-cluster';
  dialRow.dataset.ring = ring;

  const minusBtn = document.createElement('button');
  minusBtn.type = 'button';
  minusBtn.id = `ct-dial-minus-${ring}`;
  minusBtn.className = 'ct-dial-step';
  minusBtn.dataset.action = 'dial-step';
  minusBtn.dataset.ring = ring;
  minusBtn.dataset.dir = '-1';
  minusBtn.dataset.focusKey = `ct-dial-minus-${ring}`;
  minusBtn.setAttribute('aria-label', `${labelText} turn back`);
  minusBtn.textContent = '-';

  const spinbox = document.createElement('div');
  spinbox.id = `ct-dial-wheel-${ring}`;
  spinbox.className = 'ct-dial-wheel';
  spinbox.tabIndex = 0;
  spinbox.setAttribute('role', 'spinbutton');
  spinbox.setAttribute('aria-valuemin', '0');
  spinbox.setAttribute('aria-valuemax', '25');
  spinbox.setAttribute('aria-valuenow', '0');
  spinbox.setAttribute('aria-label', `${labelText} shift dial`);
  spinbox.dataset.ring = ring;
  spinbox.dataset.focusKey = `ct-dial-wheel-${ring}`;

  const dialNum = document.createElement('span');
  dialNum.className = 'ct-dial-num';
  dialNum.textContent = '+0';
  spinbox.append(dialNum);

  const plusBtn = document.createElement('button');
  plusBtn.type = 'button';
  plusBtn.id = `ct-dial-plus-${ring}`;
  plusBtn.className = 'ct-dial-step';
  plusBtn.dataset.action = 'dial-step';
  plusBtn.dataset.ring = ring;
  plusBtn.dataset.dir = '1';
  plusBtn.dataset.focusKey = `ct-dial-plus-${ring}`;
  plusBtn.setAttribute('aria-label', `${labelText} turn forward`);
  plusBtn.textContent = '+';

  const hintBadge = document.createElement('span');
  hintBadge.className = 'ct-hint-badge ct-dial-hint-badge';
  hintBadge.textContent = 'HINT';
  hintBadge.hidden = true;

  dialRow.append(minusBtn, spinbox, plusBtn);
  card.append(hintBadge, top, dialRow);
  return card;
}

function buildSkeleton(container, view, ctx) {
  const ui = getUiState(container);
  if (typeof ui.windowPointerCleanup === 'function') {
    ui.windowPointerCleanup();
    ui.windowPointerCleanup = null;
  }
  if (ui.morphTimer) {
    clearTimeout(ui.morphTimer);
    ui.morphTimer = null;
  }

  container.innerHTML = '';
  ui.isAnimating = false;
  ui.pendingAction = false;
  ui.lastPackId = view.packId;
  ui.lastShapeKey = `${view.totalTokens}:${view.sectors.map((s) => `${s.id}:${s.capacity}`).join(',')}`;
  ui.selectedTokenId = null;
  ui.activeRing = view.innerUnlocked ? 'outer' : 'inner';
  ui.lastInnerUnlocked = Boolean(view.innerUnlocked);
  ui.localWarning = '';
  ui.shiftFeedback = '';
  ui.drag = null;

  const root = document.createElement('div');
  root.className = 'ct-root';
  root.dataset.ctLocking = 'false';
  root.dataset.ctDragging = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.failed = String(Boolean(view.failed));
  root.dataset.sectorCount = String(view.sectors.length);
  root.dataset.activeRing = ui.activeRing;

  const liveRegion = document.createElement('div');
  liveRegion.id = 'ct-aria-live';
  liveRegion.className = 'ct-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  // Top Bar
  const topBar = document.createElement('div');
  topBar.className = 'ct-top-bar';

  const brandCluster = document.createElement('div');
  brandCluster.className = 'ct-brand-cluster';

  const emblem = createEmblemSpan(iconSvg, 'ct-header-emblem');

  const meters = document.createElement('div');
  meters.className = 'ct-meters';

  const spinsSummary = document.createElement('span');
  spinsSummary.id = 'ct-spins-summary';
  spinsSummary.className = 'ct-meter-spins';

  const placedSummary = document.createElement('span');
  placedSummary.id = 'ct-placed-summary';
  placedSummary.className = 'ct-meter-placed';

  meters.append(spinsSummary, placedSummary);
  brandCluster.append(emblem, meters);

  const checkBtn = document.createElement('button');
  checkBtn.type = 'button';
  checkBtn.id = 'ct-check-btn';
  checkBtn.className = 'ct-check-btn';
  checkBtn.dataset.action = 'primary-commit';
  checkBtn.dataset.focusKey = 'ct-check-btn';

  const checkLabel = document.createElement('span');
  checkLabel.className = 'ct-check-btn-label';
  checkLabel.textContent = view.primaryLabel;

  const checkHintBadge = document.createElement('span');
  checkHintBadge.className = 'ct-hint-badge ct-check-hint-badge';
  checkHintBadge.textContent = 'HINT';
  checkHintBadge.hidden = true;

  checkBtn.append(checkLabel, checkHintBadge);
  topBar.append(brandCluster, checkBtn);

  const feedbackBar = document.createElement('div');
  feedbackBar.className = 'ct-feedback-bar';

  const statusBanner = document.createElement('p');
  statusBanner.id = 'ct-status-banner';
  statusBanner.className = 'ct-status-banner';
  statusBanner.setAttribute('role', 'status');
  statusBanner.setAttribute('aria-live', 'polite');
  statusBanner.dataset.tone = 'idle';

  const inlineHint = document.createElement('p');
  inlineHint.id = 'ct-inline-hint';
  inlineHint.className = 'ct-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.setAttribute('aria-live', 'polite');
  inlineHint.hidden = true;

  feedbackBar.append(statusBanner, inlineHint);

  // Main Workspace: Pool + Wheel Stage + Inner Key Zone + Outer Sectors
  const workspace = document.createElement('div');
  workspace.className = 'ct-workspace';

  // Wheel Column
  const wheelCol = document.createElement('div');
  wheelCol.className = 'ct-wheel-stage';

  const wheelFrame = document.createElement('div');
  wheelFrame.className = 'ct-wheel-frame';
  wheelFrame.append(createConcentricCipherWheelSvg(view.sectors));

  const wheelControls = document.createElement('div');
  wheelControls.className = 'ct-wheel-controls';
  wheelControls.append(
    createRingControlCard('inner', 'Inner Ring'),
    createRingControlCard('outer', 'Outer Ring'),
  );

  const wheelGuide = document.createElement('p');
  wheelGuide.className = 'ct-wheel-guide';
  wheelGuide.textContent = 'Outer static = cipher · Inner ring = plain · Tray Ring +N adds to Outer Dial';

  wheelCol.append(wheelFrame, wheelControls, wheelGuide);

  // Board Column (Pool + Inner Key Ring + Outer Sectors)
  const boardCol = document.createElement('div');
  boardCol.className = 'ct-board-col';

  // Token Pool
  const poolSection = document.createElement('section');
  poolSection.id = 'ct-pool-section';
  poolSection.className = 'ct-pool-section';
  poolSection.setAttribute('aria-label', 'Cipher badge pool');

  const poolHeader = document.createElement('div');
  poolHeader.className = 'ct-pool-header';

  const poolTitle = document.createElement('span');
  poolTitle.className = 'ct-pool-title';
  poolTitle.textContent = 'Badges (Drag or Tap)';

  const poolDropBtn = document.createElement('button');
  poolDropBtn.type = 'button';
  poolDropBtn.id = 'ct-pool-drop';
  poolDropBtn.className = 'ct-pool-drop-btn';
  poolDropBtn.dataset.action = 'return-to-pool';
  poolDropBtn.dataset.focusKey = 'ct-pool-drop';
  poolDropBtn.textContent = 'Return to Pool';

  poolHeader.append(poolTitle, poolDropBtn);

  const poolList = document.createElement('div');
  poolList.id = 'ct-pool-list';
  poolList.className = 'ct-pool-list';

  poolSection.append(poolHeader, poolList);

  // Inner Key Zone
  const innerZone = document.createElement('section');
  innerZone.id = 'ct-inner-zone';
  innerZone.className = 'ct-inner-zone';
  innerZone.dataset.zone = 'inner';

  const innerHintBadge = document.createElement('span');
  innerHintBadge.className = 'ct-hint-badge ct-tray-hint-badge';
  innerHintBadge.textContent = 'HINT';
  innerHintBadge.hidden = true;

  const innerHead = document.createElement('div');
  innerHead.className = 'ct-inner-head';

  const innerTitleWrap = document.createElement('div');
  innerTitleWrap.className = 'ct-inner-title-wrap';

  const innerTitle = document.createElement('h2');
  innerTitle.className = 'ct-inner-title';
  innerTitle.textContent = 'Inner Key Ring';

  const innerCrib = document.createElement('span');
  innerCrib.id = 'ct-inner-crib';
  innerCrib.className = 'ct-inner-crib';
  innerCrib.textContent = view.innerCrib || 'Unlock key rule';

  innerTitleWrap.append(innerTitle, innerCrib);

  const innerRulePill = document.createElement('span');
  innerRulePill.id = 'ct-inner-rule-pill';
  innerRulePill.className = 'ct-inner-rule-pill';

  innerHead.append(innerTitleWrap, innerRulePill);

  const innerBody = document.createElement('div');
  innerBody.className = 'ct-tray-body';

  const innerTokensList = document.createElement('div');
  innerTokensList.id = 'ct-inner-tokens';
  innerTokensList.className = 'ct-tray-tokens';

  const innerPlaceBtn = document.createElement('button');
  innerPlaceBtn.type = 'button';
  innerPlaceBtn.id = 'ct-inner-place';
  innerPlaceBtn.className = 'ct-zone-place-btn';
  innerPlaceBtn.dataset.action = 'place-in-zone';
  innerPlaceBtn.dataset.zone = 'inner';
  innerPlaceBtn.dataset.focusKey = 'ct-inner-place';
  innerPlaceBtn.textContent = '+ Place Key';

  innerBody.append(innerTokensList, innerPlaceBtn);
  innerZone.append(innerHintBadge, innerHead, innerBody);

  // Outer Sector Trays
  const sectorsGrid = document.createElement('div');
  sectorsGrid.id = 'ct-trays-grid';
  sectorsGrid.className = 'ct-trays-grid';

  view.sectors.forEach((sec, idx) => {
    const card = document.createElement('section');
    card.id = `ct-sector-${sec.id}`;
    card.className = 'ct-tray ct-sector-tray';
    card.dataset.sectorId = sec.id;
    card.dataset.trayIndex = String(idx);
    card.dataset.zone = String(idx);
    card.dataset.accent = sec.accent;

    const trayHintBadge = document.createElement('span');
    trayHintBadge.className = 'ct-hint-badge ct-tray-hint-badge';
    trayHintBadge.textContent = 'HINT';
    trayHintBadge.hidden = true;

    const head = document.createElement('div');
    head.className = 'ct-tray-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'ct-tray-title-wrap';

    const marker = document.createElement('span');
    marker.className = 'ct-tray-marker';
    marker.setAttribute('aria-hidden', 'true');
    marker.textContent = accentMarker(sec.accent);

    const titleMeta = document.createElement('div');
    titleMeta.className = 'ct-tray-title-meta';

    const title = document.createElement('h2');
    title.className = 'ct-tray-label';
    title.textContent = sec.label;

    const subRow = document.createElement('div');
    subRow.className = 'ct-tray-sub';

    const offsetPill = document.createElement('span');
    offsetPill.className = 'ct-sector-offset';
    offsetPill.textContent = `Ring +${sec.offset}`;

    const cap = document.createElement('span');
    cap.className = 'ct-tray-cap';

    const effPill = document.createElement('span');
    effPill.className = 'ct-sector-eff';
    effPill.hidden = true;

    subRow.append(offsetPill, cap, effPill);
    titleMeta.append(title, subRow);
    titleWrap.append(marker, titleMeta);
    head.append(titleWrap);

    const body = document.createElement('div');
    body.className = 'ct-tray-body';

    const tokensList = document.createElement('div');
    tokensList.className = 'ct-tray-tokens';

    const placeBtn = document.createElement('button');
    placeBtn.type = 'button';
    placeBtn.id = `ct-tray-place-${sec.id}`;
    placeBtn.className = 'ct-zone-place-btn';
    placeBtn.dataset.action = 'place-in-zone';
    placeBtn.dataset.zone = String(idx);
    placeBtn.dataset.focusKey = `ct-tray-place-${sec.id}`;
    placeBtn.textContent = '+ Place here';

    body.append(tokensList, placeBtn);
    card.append(trayHintBadge, head, body);
    sectorsGrid.append(card);
  });

  boardCol.append(poolSection, innerZone, sectorsGrid);
  workspace.append(wheelCol, boardCol);

  root.append(liveRegion, topBar, feedbackBar, workspace);
  container.append(root);

  wireEvents(container, root, ui, ctx);
}

function findDropTargetAtPoint(root, clientX, clientY) {
  if (typeof document.elementsFromPoint === 'function') {
    const els = document.elementsFromPoint(clientX, clientY);
    for (const el of els) {
      if (el.closest?.('.ct-drag-ghost')) continue;
      const tokBtn = el.closest?.('.ct-token-btn');
      if (tokBtn && root.contains(tokBtn) && tokBtn.dataset.zone !== 'pool') {
        const z = tokBtn.dataset.zone;
        if (z === 'inner') {
          return { kind: 'inner', trayIndex: 'inner', swapTokenId: null, el: root.querySelector('#ct-inner-zone') };
        }
        return {
          kind: 'sector',
          trayIndex: Number(z),
          swapTokenId: tokBtn.dataset.tokenId,
          el: tokBtn.closest('.ct-sector-tray'),
        };
      }
      const innerEl = el.closest?.('#ct-inner-zone');
      if (innerEl && root.contains(innerEl)) {
        return { kind: 'inner', trayIndex: 'inner', swapTokenId: null, el: innerEl };
      }
      const secEl = el.closest?.('.ct-sector-tray');
      if (secEl && root.contains(secEl)) {
        return { kind: 'sector', trayIndex: Number(secEl.dataset.trayIndex), swapTokenId: null, el: secEl };
      }
      const poolEl = el.closest?.('#ct-pool-section');
      if (poolEl && root.contains(poolEl)) {
        return { kind: 'pool', trayIndex: null, swapTokenId: null, el: poolEl };
      }
    }
  }

  const innerEl = root.querySelector('#ct-inner-zone');
  if (innerEl) {
    const r = innerEl.getBoundingClientRect();
    if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
      return { kind: 'inner', trayIndex: 'inner', swapTokenId: null, el: innerEl };
    }
  }
  for (const secEl of root.querySelectorAll('.ct-sector-tray')) {
    const r = secEl.getBoundingClientRect();
    if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
      return { kind: 'sector', trayIndex: Number(secEl.dataset.trayIndex), swapTokenId: null, el: secEl };
    }
  }
  const poolEl = root.querySelector('#ct-pool-section');
  if (poolEl) {
    const r = poolEl.getBoundingClientRect();
    if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
      return { kind: 'pool', trayIndex: null, swapTokenId: null, el: poolEl };
    }
  }
  return null;
}

function createDragGhost(tokBtn, rect) {
  const ghost = tokBtn.cloneNode(true);
  ghost.removeAttribute('id');
  ghost.className = 'ct-token-btn ct-drag-ghost';
  ghost.style.width = `${Math.round(rect.width)}px`;
  ghost.style.height = `${Math.round(rect.height)}px`;
  ghost.style.left = '0px';
  ghost.style.top = '0px';
  ghost.style.transform = `translate3d(${Math.round(rect.left)}px, ${Math.round(rect.top)}px, 0) scale(1.06)`;
  document.body.append(ghost);
  return ghost;
}

function wireEvents(container, root, ui, initialCtx) {
  container.__ctCtx = initialCtx;

  const clearDragVisuals = (curUi) => {
    for (const el of root.querySelectorAll('[data-drop-hover]')) {
      delete el.dataset.dropHover;
    }
    for (const el of root.querySelectorAll('[data-dragging-source="true"]')) {
      delete el.dataset.draggingSource;
    }
    if (curUi.drag?.ghostEl) {
      curUi.drag.ghostEl.remove();
      curUi.drag.ghostEl = null;
    }
    root.dataset.ctDragging = 'false';
  };

  root.addEventListener('pointerdown', (event) => {
    const curUi = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingAction || ctx.complete) return;
    if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return;

    const tokBtn = event.target.closest?.('.ct-token-btn');
    if (!tokBtn || tokBtn.disabled) return;

    const rect = tokBtn.getBoundingClientRect();
    curUi.drag = {
      pointerId: event.pointerId,
      tokenId: tokBtn.dataset.tokenId,
      role: tokBtn.dataset.role,
      fromZone: tokBtn.dataset.zone,
      sourceEl: tokBtn,
      rect,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      ghostEl: null,
      lastTarget: null,
    };
  });

  const handlePointerMove = (event) => {
    if (!root.isConnected) {
      cleanupPointerListeners();
      return;
    }
    const curUi = getUiState(container);
    if (!curUi.drag || event.pointerId !== curUi.drag.pointerId) return;
    const dist = Math.hypot(event.clientX - curUi.drag.startX, event.clientY - curUi.drag.startY);
    if (!curUi.drag.dragging && dist >= 6) {
      curUi.drag.dragging = true;
      root.dataset.ctDragging = 'true';
      curUi.drag.sourceEl.dataset.draggingSource = 'true';
      curUi.drag.ghostEl = createDragGhost(curUi.drag.sourceEl, curUi.drag.rect);
    }
    if (!curUi.drag.dragging) return;

    if (curUi.drag.ghostEl) {
      const gx = Math.round(event.clientX - curUi.drag.offsetX);
      const gy = Math.round(event.clientY - curUi.drag.offsetY);
      curUi.drag.ghostEl.style.transform = `translate3d(${gx}px, ${gy}px, 0) scale(1.06)`;
    }

    const target = findDropTargetAtPoint(root, event.clientX, event.clientY);
    for (const el of root.querySelectorAll('[data-drop-hover]')) {
      delete el.dataset.dropHover;
    }
    if (target?.el) {
      const validForRole =
        target.kind === 'pool' ||
        (curUi.drag.role === 'key' && target.kind === 'inner') ||
        (curUi.drag.role === 'theme' && target.kind === 'sector');
      target.el.dataset.dropHover = validForRole ? 'valid' : 'invalid';
      curUi.drag.lastTarget = target;
    }
  };

  const handlePointerUp = async (event) => {
    if (!root.isConnected) {
      cleanupPointerListeners();
      return;
    }
    const curUi = getUiState(container);
    if (!curUi.drag || event.pointerId !== curUi.drag.pointerId) return;
    const drag = curUi.drag;
    clearDragVisuals(curUi);
    curUi.drag = null;

    if (!drag.dragging) return;
    curUi.suppressNextClickUntil = Date.now() + 90;
    curUi.suppressClickTokenId = drag.tokenId;

    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingAction || ctx.complete) return;

    const target = findDropTargetAtPoint(root, event.clientX, event.clientY) ?? drag.lastTarget;
    if (!target) return;

    curUi.localWarning = '';
    const out = await ctx.dispatch({
      type: 'ASSIGN_TRAY',
      tokenId: drag.tokenId,
      trayIndex: target.trayIndex,
      ...(target.swapTokenId ? { swapTokenId: target.swapTokenId } : {}),
    });
    if (out?.accepted) {
      curUi.selectedTokenId = null;
      syncSelectionDom(root, curUi);
    } else if (out && !out.accepted && out.reason) {
      curUi.localWarning = out.reason;
      updateStatusBanner(root, curUi, null);
      announceLive(root, curUi, out.reason);
    }
  };

  const handlePointerCancel = (event) => {
    if (!root.isConnected) {
      cleanupPointerListeners();
      return;
    }
    const curUi = getUiState(container);
    if (curUi.drag && event.pointerId !== undefined && event.pointerId !== curUi.drag.pointerId) return;
    clearDragVisuals(curUi);
    curUi.drag = null;
  };

  const pointerTarget = typeof window !== 'undefined' ? window : root;
  function cleanupPointerListeners() {
    pointerTarget.removeEventListener('pointermove', handlePointerMove);
    pointerTarget.removeEventListener('pointerup', handlePointerUp);
    pointerTarget.removeEventListener('pointercancel', handlePointerCancel);
    if (ui.windowPointerCleanup === cleanupPointerListeners) {
      ui.windowPointerCleanup = null;
    }
  }
  pointerTarget.addEventListener('pointermove', handlePointerMove);
  pointerTarget.addEventListener('pointerup', handlePointerUp);
  pointerTarget.addEventListener('pointercancel', handlePointerCancel);
  ui.windowPointerCleanup = cleanupPointerListeners;

  root.addEventListener('click', async (event) => {
    const curUi = getUiState(container);
    const clickedTokenId = event.target.closest?.('.ct-token-btn')?.dataset?.tokenId ?? null;
    if (
      Date.now() < curUi.suppressNextClickUntil &&
      clickedTokenId &&
      clickedTokenId === curUi.suppressClickTokenId
    ) {
      return;
    }

    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingAction || ctx.complete) return;

    // Direct 1-click sector jump on static A-Z outer reference ring
    const wedge = event.target.closest?.('.ct-wheel-wedge[data-wheel-letter-idx]');
    if (wedge) {
      const targetShift = Number(wedge.dataset.wheelLetterIdx);
      if (Number.isInteger(targetShift) && targetShift >= 0 && targetShift <= 25) {
        curUi.localWarning = '';
        const out = await ctx.dispatch({
          type: 'SET_SHIFT',
          ring: curUi.activeRing,
          shift: targetShift,
        });
        if (out && !out.accepted && out.reason) {
          curUi.localWarning = out.reason;
          updateStatusBanner(root, curUi, null);
          announceLive(root, curUi, out.reason);
        }
      }
      return;
    }

    const btn = event.target.closest?.('button[data-action]');
    if (!btn || btn.disabled) return;

    const action = btn.dataset.action;

    if (action === 'focus-ring') {
      const ring = btn.dataset.ring === 'outer' ? 'outer' : 'inner';
      curUi.activeRing = ring;
      root.dataset.activeRing = ring;
      const latestView = container.__ctLastView;
      if (latestView) {
        syncWheelAndDials(root, latestView, curUi, ctx);
      }
      return;
    }

    if (action === 'select-token') {
      const tokId = btn.dataset.tokenId;
      curUi.localWarning = '';
      curUi.selectedTokenId = curUi.selectedTokenId === tokId ? null : tokId;
      syncSelectionDom(root, curUi);
      syncWheelLetterHighlights(root, curUi, container.__ctLastView);
      return;
    }

    if (action === 'place-in-zone') {
      const zone = btn.dataset.zone;
      if (!curUi.selectedTokenId) {
        curUi.localWarning = 'Drag a badge or tap one first, then tap Place.';
        updateStatusBanner(root, curUi, null);
        announceLive(root, curUi, curUi.localWarning);
        return;
      }
      const tokId = curUi.selectedTokenId;
      curUi.localWarning = '';
      const out = await ctx.dispatch({
        type: 'ASSIGN_TRAY',
        tokenId: tokId,
        trayIndex: zone === 'inner' ? 'inner' : Number(zone),
      });
      if (out?.accepted) {
        curUi.selectedTokenId = null;
        syncSelectionDom(root, curUi);
        syncWheelLetterHighlights(root, curUi, container.__ctLastView);
      } else if (out && !out.accepted && out.reason) {
        curUi.localWarning = out.reason;
        updateStatusBanner(root, curUi, null);
        announceLive(root, curUi, out.reason);
      }
      return;
    }

    if (action === 'return-to-pool') {
      if (!curUi.selectedTokenId) return;
      const tokId = curUi.selectedTokenId;
      curUi.localWarning = '';
      const out = await ctx.dispatch({
        type: 'ASSIGN_TRAY',
        tokenId: tokId,
        trayIndex: null,
      });
      if (out?.accepted) {
        curUi.selectedTokenId = null;
        syncSelectionDom(root, curUi);
        syncWheelLetterHighlights(root, curUi, container.__ctLastView);
      } else if (out && !out.accepted && out.reason) {
        curUi.localWarning = out.reason;
        updateStatusBanner(root, curUi, null);
        announceLive(root, curUi, out.reason);
      }
      return;
    }

    if (action === 'dial-step') {
      const ring = btn.dataset.ring === 'outer' ? 'outer' : 'inner';
      const dir = Number(btn.dataset.dir);
      const wheel = root.querySelector(`#ct-dial-wheel-${ring}`);
      const curShift = Number(wheel?.getAttribute('aria-valuenow') ?? 0);
      const nextShift = ((curShift + dir) % 26 + 26) % 26;
      curUi.activeRing = ring;
      root.dataset.activeRing = ring;
      curUi.localWarning = '';
      const out = await ctx.dispatch({
        type: 'SET_SHIFT',
        ring,
        shift: nextShift,
      });
      if (out && !out.accepted && out.reason) {
        curUi.localWarning = out.reason;
        updateStatusBanner(root, curUi, null);
        announceLive(root, curUi, out.reason);
      }
      return;
    }

    if (action === 'primary-commit') {
      const commitType = btn.dataset.commitType || 'CHECK_TRAYS';
      curUi.pendingAction = true;
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
      curUi.localWarning = '';
      try {
        const out = await ctx.dispatch({ type: commitType });
        if (out && !out.accepted && out.reason) {
          curUi.localWarning = out.reason;
          updateStatusBanner(root, curUi, null);
          announceLive(root, curUi, out.reason);
        }
      } finally {
        curUi.pendingAction = false;
        const latestCtx = getLatestCtx(container, initialCtx);
        if (root.isConnected && !curUi.isAnimating && !latestCtx.complete) {
          btn.disabled = false;
          btn.setAttribute('aria-disabled', 'false');
        }
      }
    }
  });

  root.addEventListener('keydown', async (event) => {
    const curUi = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingAction || ctx.complete) return;

    const wedge = event.target.closest?.('.ct-wheel-wedge[data-wheel-letter-idx]');
    if (wedge && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      const targetShift = Number(wedge.dataset.wheelLetterIdx);
      if (Number.isInteger(targetShift) && targetShift >= 0 && targetShift <= 25) {
        curUi.localWarning = '';
        const out = await ctx.dispatch({
          type: 'SET_SHIFT',
          ring: curUi.activeRing,
          shift: targetShift,
        });
        if (out && !out.accepted && out.reason) {
          curUi.localWarning = out.reason;
          updateStatusBanner(root, curUi, null);
          announceLive(root, curUi, out.reason);
        }
      }
      return;
    }

    const wheel = event.target.closest?.('.ct-dial-wheel');
    if (!wheel) return;
    const ring = wheel.dataset.ring === 'outer' ? 'outer' : 'inner';
    const curShift = Number(wheel.getAttribute('aria-valuenow') ?? 0);
    const step = event.shiftKey ? 5 : 1;

    let nextShift = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      nextShift = (curShift + step) % 26;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      nextShift = ((curShift - step) % 26 + 26) % 26;
    } else if (event.key === 'PageUp') {
      nextShift = (curShift + 5) % 26;
    } else if (event.key === 'PageDown') {
      nextShift = ((curShift - 5) % 26 + 26) % 26;
    } else if (event.key === 'Home') {
      nextShift = 0;
    } else if (event.key === 'End') {
      nextShift = 25;
    }
    if (nextShift === null) return;
    event.preventDefault();
    curUi.activeRing = ring;
    root.dataset.activeRing = ring;
    curUi.localWarning = '';
    const out = await ctx.dispatch({
      type: 'SET_SHIFT',
      ring,
      shift: nextShift,
    });
    if (out && !out.accepted && out.reason) {
      curUi.localWarning = out.reason;
      updateStatusBanner(root, curUi, null);
      announceLive(root, curUi, out.reason);
    }
  });
}

function syncWheelLetterHighlights(root, ui, view = null) {
  const lit = new Set();
  if (!view?.complete) {
    if (ui.selectedTokenId) {
      const tokBtn = root.querySelector(`#ct-token-${CSS.escape(ui.selectedTokenId)}`);
      const cipher = tokBtn?.querySelector('.ct-token-cipher')?.textContent || tokBtn?.querySelector('.ct-token-letters')?.textContent || '';
      for (const ch of cipher) {
        if (ch >= 'A' && ch <= 'Z') lit.add(ch);
      }
    } else if (!view?.innerUnlocked) {
      for (const tokBtn of root.querySelectorAll('#ct-inner-tokens .ct-token-btn')) {
        const cipher = tokBtn.querySelector('.ct-token-cipher')?.textContent || tokBtn.querySelector('.ct-token-letters')?.textContent || '';
        for (const ch of cipher) {
          if (ch >= 'A' && ch <= 'Z') lit.add(ch);
        }
      }
    }
  }

  for (const wedge of root.querySelectorAll('.ct-wheel-wedge[data-wheel-letter]')) {
    const ch = wedge.dataset.wheelLetter;
    wedge.dataset.cipherLit = String(lit.has(ch));
  }
}

function syncSelectionDom(root, ui) {
  const selectedId = ui.selectedTokenId;
  let selectedRole = null;
  let selectedInZone = false;
  let selectedLabel = '';

  for (const btn of root.querySelectorAll('.ct-token-btn')) {
    const isSel = selectedId !== null && btn.dataset.tokenId === selectedId;
    btn.dataset.selected = String(isSel);
    btn.setAttribute('aria-pressed', String(isSel));
    if (isSel) {
      selectedRole = btn.dataset.role;
      selectedInZone = btn.dataset.zone !== 'pool';
      selectedLabel = btn.querySelector('.ct-token-letters')?.textContent ?? '';
    }
  }

  const innerPlace = root.querySelector('#ct-inner-place');
  if (innerPlace) {
    const ready = selectedRole === 'key';
    innerPlace.textContent = ready ? `Place ${selectedLabel}` : '+ Place Key';
    innerPlace.dataset.ready = String(ready);
  }

  for (const placeBtn of root.querySelectorAll('.ct-sector-tray .ct-zone-place-btn')) {
    const ready = selectedRole === 'theme';
    placeBtn.textContent = ready ? `Place ${selectedLabel}` : '+ Place here';
    placeBtn.dataset.ready = String(ready);
  }

  const poolDropBtn = root.querySelector('#ct-pool-drop');
  if (poolDropBtn) {
    poolDropBtn.hidden = !selectedInZone;
    poolDropBtn.disabled = !selectedInZone;
  }
}

function syncWheelAndDials(root, view, ui, ctx) {
  const locked = Boolean(ctx?.complete || ui.isAnimating);
  if (view.innerUnlocked && !ui.lastInnerUnlocked) {
    ui.activeRing = 'outer';
  } else if (!view.innerUnlocked) {
    ui.activeRing = 'inner';
  }
  ui.lastInnerUnlocked = Boolean(view.innerUnlocked);
  root.dataset.activeRing = ui.activeRing;

  for (const wedge of root.querySelectorAll('.ct-wheel-wedge[data-wheel-letter-idx]')) {
    wedge.setAttribute('tabindex', locked ? '-1' : '0');
    wedge.setAttribute('aria-disabled', String(locked));
  }

  // Rotate concentric SVG A-Z rings
  const innerRingEl = root.querySelector('#ct-wheel-inner-ring');
  if (innerRingEl) {
    const deg = view.innerShift * STEP_DEG;
    innerRingEl.style.transform = `rotate(${deg.toFixed(2)}deg)`;
    innerRingEl.dataset.unlocked = String(Boolean(view.innerUnlocked));
    innerRingEl.dataset.active = String(ui.activeRing === 'inner');
  }

  const outerRingEl = root.querySelector('#ct-wheel-outer-ring');
  if (outerRingEl) {
    const deg = view.outerShift * STEP_DEG;
    outerRingEl.style.transform = `rotate(${deg.toFixed(2)}deg)`;
    outerRingEl.dataset.locked = String(!view.innerUnlocked);
    outerRingEl.dataset.engaged = String(Boolean(view.outerEngaged));
    outerRingEl.dataset.active = String(ui.activeRing === 'outer');
  }

  // Update center hub readout
  const activeShift = ui.activeRing === 'outer' ? view.outerShift : view.innerShift;
  const hubTitle = root.querySelector('#ct-wheel-hub-title');
  const hubShift = root.querySelector('#ct-wheel-hub-shift');
  const hubMap = root.querySelector('#ct-wheel-hub-map');
  if (hubTitle) hubTitle.textContent = ui.activeRing === 'outer' ? 'OUTER RING' : 'INNER KEY';
  if (hubShift) hubShift.textContent = `+${activeShift}`;
  if (hubMap) hubMap.textContent = `${ALPHABET[activeShift]} -> A`;

  // Sync Inner dial controls
  const innerCtrl = root.querySelector('#ct-inner-wheel-controls');
  if (innerCtrl) {
    innerCtrl.dataset.active = String(ui.activeRing === 'inner');
    innerCtrl.dataset.locked = String(locked || view.innerUnlocked);
    const pill = innerCtrl.querySelector('#ct-ring-pill-inner');
    if (pill) {
      pill.textContent = view.innerUnlocked ? 'Unlocked' : 'Aiming';
      pill.dataset.tone = view.innerUnlocked ? 'ok' : 'idle';
    }
    const innerSpin = innerCtrl.querySelector('#ct-dial-wheel-inner');
    if (innerSpin) {
      const dis = locked || view.innerUnlocked;
      innerSpin.tabIndex = dis ? -1 : 0;
      innerSpin.setAttribute('aria-disabled', String(dis));
      innerSpin.setAttribute('aria-valuenow', String(view.innerShift));
      innerSpin.setAttribute('aria-valuetext', view.innerDialLabel);
      const num = innerSpin.querySelector('.ct-dial-num');
      if (num) num.textContent = `+${view.innerShift}`;
    }
    for (const stepBtn of innerCtrl.querySelectorAll('.ct-dial-step')) {
      const dis = locked || view.innerUnlocked;
      stepBtn.disabled = dis;
      stepBtn.setAttribute('aria-disabled', String(dis));
    }
  }

  // Sync Outer dial controls
  const outerCtrl = root.querySelector('#ct-outer-wheel-controls');
  if (outerCtrl) {
    outerCtrl.dataset.active = String(ui.activeRing === 'outer');
    outerCtrl.dataset.locked = String(locked || !view.innerUnlocked);
    const pill = outerCtrl.querySelector('#ct-ring-pill-outer');
    if (pill) {
      if (!view.innerUnlocked) {
        pill.textContent = 'Locked';
        pill.dataset.tone = 'locked';
      } else if (view.outerEngaged) {
        pill.textContent = 'Decoded';
        pill.dataset.tone = 'ok';
      } else {
        pill.textContent = 'Aiming';
        pill.dataset.tone = 'idle';
      }
    }
    const outerSpin = outerCtrl.querySelector('#ct-dial-wheel-outer');
    if (outerSpin) {
      const dis = locked || !view.innerUnlocked;
      outerSpin.tabIndex = dis ? -1 : 0;
      outerSpin.setAttribute('aria-disabled', String(dis));
      outerSpin.setAttribute('aria-valuenow', String(view.outerShift));
      outerSpin.setAttribute('aria-valuetext', view.outerDialLabel);
      const num = outerSpin.querySelector('.ct-dial-num');
      if (num) num.textContent = `+${view.outerShift}`;
    }
    for (const stepBtn of outerCtrl.querySelectorAll('.ct-dial-step')) {
      const dis = locked || !view.innerUnlocked;
      stepBtn.disabled = dis;
      stepBtn.setAttribute('aria-disabled', String(dis));
    }
  }
}

function syncPoolAndZones(root, view, ui, ctx) {
  const locked = Boolean(ctx?.complete || ui.isAnimating);

  // Sync pool
  const poolList = root.querySelector('#ct-pool-list');
  const poolSection = root.querySelector('#ct-pool-section');
  if (poolList && poolSection) {
    poolList.innerHTML = '';
    if (view.pool.length === 0) {
      poolSection.dataset.empty = 'true';
      const emptyNote = document.createElement('span');
      emptyNote.className = 'ct-pool-empty-note';
      emptyNote.textContent = 'All badges placed on rings.';
      poolList.append(emptyNote);
    } else {
      poolSection.dataset.empty = 'false';
      for (const tok of view.pool) {
        const btn = createTokenButton(tok, 'pool');
        btn.disabled = locked;
        btn.setAttribute('aria-disabled', String(locked));
        poolList.append(btn);
      }
    }
  }

  // Sync Inner Key Zone
  const innerZone = root.querySelector('#ct-inner-zone');
  if (innerZone) {
    innerZone.dataset.unlocked = String(Boolean(view.innerUnlocked));
    const rulePill = innerZone.querySelector('#ct-inner-rule-pill');
    if (rulePill) {
      if (view.innerUnlocked && view.innerRuleText) {
        rulePill.textContent = `Key: ${view.innerRuleText}`;
        rulePill.dataset.tone = 'ok';
      } else {
        rulePill.textContent = `${view.innerRing.count}/${view.innerRing.capacity}`;
        rulePill.dataset.tone = 'idle';
      }
    }
    const innerList = innerZone.querySelector('#ct-inner-tokens');
    if (innerList) {
      innerList.innerHTML = '';
      for (const tok of view.innerRing.tokens) {
        const btn = createTokenButton(tok, 'inner');
        const dis = locked || view.innerUnlocked;
        btn.disabled = dis;
        btn.setAttribute('aria-disabled', String(dis));
        innerList.append(btn);
      }
    }
    const innerPlaceBtn = innerZone.querySelector('#ct-inner-place');
    if (innerPlaceBtn) {
      const full = view.innerRing.count >= view.innerRing.capacity;
      const hide = full || locked || view.innerUnlocked;
      innerPlaceBtn.hidden = hide;
      innerPlaceBtn.disabled = hide;
      innerPlaceBtn.setAttribute('aria-disabled', String(hide));
    }
  }

  // Sync Outer Sector Trays
  const sectorEls = root.querySelectorAll('.ct-sector-tray');
  view.sectors.forEach((sec, idx) => {
    const card = sectorEls[idx];
    if (!card) return;
    card.dataset.engaged = String(Boolean(view.outerEngaged));

    const cap = card.querySelector('.ct-tray-cap');
    if (cap) {
      cap.textContent = `${sec.count}/${sec.capacity}`;
    }

    const effPill = card.querySelector('.ct-sector-eff');
    if (effPill) {
      if (view.outerEngaged) {
        effPill.hidden = false;
        effPill.textContent = `Shift +${sec.effectiveShift}`;
      } else {
        effPill.hidden = true;
        effPill.textContent = '';
      }
    }

    const tokensList = card.querySelector('.ct-tray-tokens');
    if (tokensList) {
      tokensList.innerHTML = '';
      for (const tok of sec.tokens) {
        const btn = createTokenButton(tok, String(idx));
        btn.disabled = locked;
        btn.setAttribute('aria-disabled', String(locked));
        tokensList.append(btn);
      }
    }

    const placeBtn = card.querySelector('.ct-zone-place-btn');
    if (placeBtn) {
      const isFull = sec.count >= sec.capacity;
      placeBtn.hidden = isFull || locked;
      placeBtn.disabled = isFull || locked;
      placeBtn.setAttribute('aria-disabled', String(isFull || locked));
    }
  });

  if (ui.selectedTokenId) {
    const stillExists =
      view.pool.some((t) => t.id === ui.selectedTokenId) ||
      view.innerRing.tokens.some((t) => t.id === ui.selectedTokenId) ||
      view.sectors.some((sec) => sec.tokens.some((t) => t.id === ui.selectedTokenId));
    if (!stillExists) ui.selectedTokenId = null;
  }
  syncSelectionDom(root, ui);
  syncWheelLetterHighlights(root, ui, view);
}

function syncMetersAndControls(root, view, ui, ctx) {
  const spinsEl = root.querySelector('#ct-spins-summary');
  if (spinsEl) {
    spinsEl.textContent = `Spins: ${view.spinsUsed}/${view.maxSpins} · Par ${view.par}`;
    spinsEl.dataset.overPar = String(view.spinsUsed > view.par);
    spinsEl.dataset.low = String(view.spinsLeft <= 1 && !view.solved);
  }

  const placedEl = root.querySelector('#ct-placed-summary');
  if (placedEl) {
    placedEl.textContent = `${view.assignedCount}/${view.totalTokens} placed`;
  }

  const locked = Boolean(ctx?.complete || ui.isAnimating);
  const checkBtn = root.querySelector('#ct-check-btn');
  if (checkBtn) {
    const disabled = locked || ui.pendingAction;
    checkBtn.disabled = disabled;
    checkBtn.setAttribute('aria-disabled', String(disabled));
    checkBtn.dataset.commitType = view.primaryAction;
    const lbl = checkBtn.querySelector('.ct-check-btn-label');
    if (lbl) lbl.textContent = view.primaryLabel;
  }
}

function updateStatusBanner(root, ui, view, { locking = false } = {}) {
  const banner = root.querySelector('#ct-status-banner');
  if (!banner) return;

  if (locking) {
    banner.dataset.visible = 'false';
    void banner.offsetWidth;
    banner.dataset.tone = 'solved';
    banner.dataset.visible = 'true';
    banner.textContent = 'Two-ring chain locked! Inner key and all outer sectors match cleanly.';
    return;
  }

  if (view?.solved) {
    banner.dataset.tone = 'solved';
    banner.dataset.visible = 'true';
    banner.textContent = view.statusMessage;
    return;
  }

  if (view?.failed) {
    banner.dataset.tone = 'warn';
    banner.dataset.visible = 'true';
    banner.textContent = view.statusMessage;
    return;
  }

  if (ui.localWarning) {
    banner.dataset.tone = 'warn';
    banner.dataset.visible = 'true';
    banner.textContent = ui.localWarning;
    return;
  }

  if (ui.shiftFeedback) {
    banner.dataset.tone = view?.innerUnlocked && !view?.outerEngaged ? 'unlocked' : 'idle';
    banner.dataset.visible = 'true';
    banner.textContent = ui.shiftFeedback;
    return;
  }

  if (view) {
    let tone = 'idle';
    if (view.hasCheckedCurrent || view.lastInnerFailed) {
      tone = 'mismatch';
    } else if (view.innerUnlocked && !view.outerEngaged) {
      tone = 'unlocked';
    }
    banner.dataset.tone = tone;
    banner.dataset.visible = 'true';
    banner.textContent = view.statusMessage;
  }
}

function applyActiveHint(root, ctx) {
  const inlineHint = root.querySelector('#ct-inline-hint');
  const activeHint = !ctx?.complete ? ctx?.activeHint : null;

  if (inlineHint) {
    if (activeHint?.text) {
      inlineHint.textContent = activeHint.text;
      inlineHint.hidden = false;
    } else {
      inlineHint.textContent = '';
      inlineHint.hidden = true;
    }
  }

  const targetIds = new Set(
    Array.isArray(activeHint?.target?.targetIds) ? activeHint.target.targetIds : [],
  );

  for (const el of root.querySelectorAll(
    '#ct-inner-zone, .ct-sector-tray, .ct-ring-ctrl, #ct-check-btn',
  )) {
    const isTarget = targetIds.has(el.id);
    el.dataset.hintTarget = String(isTarget);
    const badge = el.querySelector(':scope > .ct-hint-badge');
    if (badge) {
      badge.hidden = !isTarget;
      if (isTarget && activeHint?.target?.badge) {
        badge.textContent = activeHint.target.badge;
      }
    }
  }
}

function triggerDecodeMorph(root, ui, reducedMotion) {
  if (reducedMotion) return;
  for (const el of root.querySelectorAll('.ct-inner-zone, .ct-sector-tray')) {
    el.setAttribute('data-morphing', 'true');
  }
  if (ui.morphTimer) clearTimeout(ui.morphTimer);
  ui.morphTimer = setTimeout(() => {
    ui.morphTimer = null;
    for (const el of root.querySelectorAll('[data-morphing="true"]')) {
      el.removeAttribute('data-morphing');
    }
  }, 200);
}

async function runSolveLockBeat(root, view, ui, ctx, reducedMotion) {
  ui.isAnimating = true;
  root.dataset.ctLocking = 'true';
  syncWheelAndDials(root, view, ui, ctx);
  syncPoolAndZones(root, view, ui, ctx);
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view, { locking: true });
  announceLive(root, ui, 'Two-ring chain locked! Inner key and all outer sectors match cleanly.');

  await waitMs(reducedMotion ? 250 : 600);

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  ui.isAnimating = false;
  root.dataset.ctLocking = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.failed = String(Boolean(view.failed));
  syncWheelAndDials(root, view, ui, ctx);
  syncPoolAndZones(root, view, ui, ctx);
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view);
}

export async function renderPlayfield(container, view, ctx) {
  container.__ctCtx = ctx;
  container.__ctLastView = view;
  buildSkeleton(container, view, ctx);
  const ui = getUiState(container);
  const root = container.querySelector('.ct-root');
  syncWheelAndDials(root, view, ui, ctx);
  syncPoolAndZones(root, view, ui, ctx);
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view);
  applyActiveHint(root, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__ctCtx = ctx;
  container.__ctLastView = view;
  const ui = getUiState(container);
  let root = container.querySelector('.ct-root');
  const shapeKey = `${view.totalTokens}:${view.sectors.map((s) => `${s.id}:${s.capacity}`).join(',')}`;

  if (!root || ui.lastPackId !== view.packId || ui.lastShapeKey !== shapeKey) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.ct-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);

  if (effects.includes('reset') || effects.includes('undo')) {
    ui.localWarning = '';
    ui.shiftFeedback = '';
    ui.selectedTokenId = null;
  } else if (effects.includes('set-inner-shift')) {
    ui.shiftFeedback = `Inner Ring aligned to +${view.innerShift} (${ALPHABET[view.innerShift]} -> A)`;
    announceLive(root, ui, ui.shiftFeedback);
  } else if (effects.includes('set-outer-shift')) {
    ui.shiftFeedback = `Outer Ring aligned to +${view.outerShift} (${ALPHABET[view.outerShift]} -> A)`;
    announceLive(root, ui, ui.shiftFeedback);
  } else if (!effects.includes('set-shift')) {
    ui.shiftFeedback = '';
  }

  applyActiveHint(root, ctx);

  if (effects.includes('solved')) {
    await runSolveLockBeat(root, view, ui, ctx, reducedMotion);
    return;
  }

  root.dataset.ctLocking = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.failed = String(Boolean(view.failed));
  syncWheelAndDials(root, view, ui, ctx);
  syncPoolAndZones(root, view, ui, ctx);
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view);

  if (effects.includes('unlock-inner') || effects.includes('engage-outer')) {
    triggerDecodeMorph(root, ui, reducedMotion);
  }
}
