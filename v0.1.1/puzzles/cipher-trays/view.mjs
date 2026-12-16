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
      activeTrayIndex: 0,
      angleShift: 0,
      angleDeg: 0,
      localWarning: '',
      shiftFeedback: '',
      liveToggle: false,
      suppressNextClickUntil: 0,
      suppressClickTokenId: null,
      suppressWheelClickUntil: 0,
      suppressWheelWedgeIdx: null,
      morphTimer: null,
      drag: null,
      wheelDrag: null,
      windowPointerCleanup: null,
    };
    UI_STATE_BY_CONTAINER.set(container, state);
  }
  return state;
}

function shortestArcStepDelta(prevShift, nextShift) {
  return (((nextShift - prevShift + 13) % 26) + 26) % 26 - 13;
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

function createSingleCipherWheelSvg() {
  const cx = 160;
  const cy = 160;
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 320 320',
    id: 'ct-wheel-svg',
    class: 'ct-wheel-svg',
    role: 'img',
    'aria-label': 'Single rotating A to Z cipher wheel',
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

  // 1. Static Outer Cipher Reference Rim (r = 114..153)
  const staticGroup = svgEl('g', { class: 'ct-wheel-static-ring' });
  for (let i = 0; i < 26; i += 1) {
    const midDeg = i * STEP_DEG;
    const startDeg = midDeg - STEP_DEG / 2;
    const endDeg = midDeg + STEP_DEG / 2;
    const ch = ALPHABET[i];

    const wedgeGroup = svgEl('g', {
      class: 'ct-wheel-wedge',
      tabindex: i === 0 ? '0' : '-1',
      role: 'button',
      'aria-label': `Cipher letter ${ch}`,
      'data-wheel-letter-idx': String(i),
      'data-wheel-letter': ch,
    });
    wedgeGroup.append(
      svgEl('path', {
        d: sectorPath(cx, cy, 114, 153, startDeg, endDeg),
        class: 'ct-wedge-bg',
        fill: i === 0 ? '#fde68a' : i % 2 === 0 ? '#fffdf8' : '#f3ead5',
        stroke: '#cbb996',
        'stroke-width': '0.9',
      }),
    );

    const rad = (midDeg * Math.PI) / 180;
    const tx = (cx + 133.5 * Math.sin(rad)).toFixed(2);
    const ty = (cy - 133.5 * Math.cos(rad)).toFixed(2);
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

  // 2. Wide Rotating Inner Decoded Ring (r = 64..111)
  const innerRing = svgEl('g', {
    id: 'ct-wheel-ring',
    class: 'ct-wheel-ring',
  });
  innerRing.append(
    svgEl('circle', {
      cx,
      cy,
      r: '111',
      fill: '#fef3c7',
      stroke: '#92400e',
      'stroke-width': '1.8',
    }),
  );
  for (let i = 0; i < 26; i += 1) {
    const midDeg = i * STEP_DEG;
    const startDeg = midDeg - STEP_DEG / 2;
    const endDeg = midDeg + STEP_DEG / 2;
    const ch = ALPHABET[i];
    innerRing.append(
      svgEl('path', {
        d: sectorPath(cx, cy, 64, 111, startDeg, endDeg),
        fill: i === 0 ? '#0f766e' : i % 2 === 0 ? '#fffbeb' : '#fef3c7',
        stroke: '#d9b574',
        'stroke-width': '0.85',
      }),
    );
    const rad = (midDeg * Math.PI) / 180;
    const tx = (cx + 87.5 * Math.sin(rad)).toFixed(2);
    const ty = (cy - 87.5 * Math.cos(rad)).toFixed(2);
    const label = svgEl('text', {
      x: tx,
      y: ty,
      transform: `rotate(${midDeg.toFixed(2)} ${tx} ${ty})`,
      class: i === 0 ? 'ct-wheel-letter ct-wheel-letter-anchor' : 'ct-wheel-letter ct-wheel-letter-decoded',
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
      points: '160,1 153,11 167,11',
      fill: '#172554',
    }),
  );

  // 3. Center Hub Readout (r = 61)
  const hub = svgEl('g', { class: 'ct-wheel-hub' });
  hub.append(
    svgEl('circle', {
      cx,
      cy,
      r: '61',
      fill: '#fffdf8',
      stroke: '#172554',
      'stroke-width': '2',
    }),
  );

  const hubShift = svgEl('text', {
    id: 'ct-wheel-hub-shift',
    x: cx,
    y: '150',
    class: 'ct-hub-shift',
    'text-anchor': 'middle',
  });
  hubShift.textContent = '+0';

  const hubMap = svgEl('text', {
    id: 'ct-wheel-hub-map',
    x: cx,
    y: '173',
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

  hub.append(hubShift, hubMap, hubGuide);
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
  btn.dataset.role = 'theme';
  btn.dataset.zone = zoneKey;
  btn.dataset.trayIndex = zoneKey;
  btn.dataset.focusKey = `ct-token-${token.id}`;
  btn.setAttribute('aria-pressed', 'false');

  const letters = document.createElement('span');
  letters.className = 'ct-token-letters';
  letters.textContent = token.text;

  const sub = document.createElement('span');
  sub.className = 'ct-token-cipher';
  sub.textContent = token.cipher;
  sub.hidden = token.text === token.cipher;

  btn.append(letters, sub);
  return btn;
}

function createSingleWheelControls() {
  const controls = document.createElement('div');
  controls.id = 'ct-wheel-controls';
  controls.className = 'ct-wheel-controls';

  const hintBadge = document.createElement('span');
  hintBadge.className = 'ct-hint-badge ct-dial-hint-badge';
  hintBadge.textContent = 'HINT';
  hintBadge.hidden = true;

  const dialRow = document.createElement('div');
  dialRow.className = 'ct-dial-cluster';

  const minusBtn = document.createElement('button');
  minusBtn.type = 'button';
  minusBtn.id = 'ct-dial-minus';
  minusBtn.className = 'ct-dial-step';
  minusBtn.dataset.action = 'dial-step';
  minusBtn.dataset.dir = '-1';
  minusBtn.dataset.focusKey = 'ct-dial-minus';
  minusBtn.setAttribute('aria-label', 'Turn wheel back');
  minusBtn.textContent = '-';

  const spinbox = document.createElement('div');
  spinbox.id = 'ct-dial-wheel';
  spinbox.className = 'ct-dial-wheel';
  spinbox.tabIndex = 0;
  spinbox.setAttribute('role', 'spinbutton');
  spinbox.setAttribute('aria-valuemin', '0');
  spinbox.setAttribute('aria-valuemax', '25');
  spinbox.setAttribute('aria-valuenow', '0');
  spinbox.setAttribute('aria-label', 'Cipher wheel shift dial');
  spinbox.dataset.focusKey = 'ct-dial-wheel';

  const dialNum = document.createElement('span');
  dialNum.className = 'ct-dial-num';
  dialNum.textContent = '+0';
  spinbox.append(dialNum);

  const plusBtn = document.createElement('button');
  plusBtn.type = 'button';
  plusBtn.id = 'ct-dial-plus';
  plusBtn.className = 'ct-dial-step';
  plusBtn.dataset.action = 'dial-step';
  plusBtn.dataset.dir = '1';
  plusBtn.dataset.focusKey = 'ct-dial-plus';
  plusBtn.setAttribute('aria-label', 'Turn wheel forward');
  plusBtn.textContent = '+';

  dialRow.append(minusBtn, spinbox, plusBtn);
  controls.append(hintBadge, dialRow);
  return controls;
}

function createGuidePanel() {
  const details = document.createElement('details');
  details.id = 'ct-guide';
  details.className = 'ct-guide';
  details.open = true;

  const summary = document.createElement('summary');
  summary.className = 'ct-guide-summary';
  summary.textContent = 'How to Play';

  const steps = document.createElement('ol');
  steps.className = 'ct-guide-steps';

  const items = [
    'Spin or drag the cipher wheel freely (0 cost) to live-decode word badges — outer letters are cipher, inner letters are decoded.',
    'Select a category tray, place its matching words, and press Lock — watch out for false friends across trays!',
  ];
  for (const text of items) {
    const li = document.createElement('li');
    li.textContent = text;
    steps.append(li);
  }

  details.append(summary, steps);
  return details;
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
  ui.angleShift = view.shift;
  ui.angleDeg = view.shift * STEP_DEG;
  const firstUnlocked = view.sectors.findIndex((s) => !s.locked);
  ui.activeTrayIndex = firstUnlocked >= 0 ? firstUnlocked : 0;
  ui.localWarning = '';
  ui.shiftFeedback = '';
  ui.drag = null;
  ui.wheelDrag = null;

  const root = document.createElement('div');
  root.className = 'ct-root';
  root.dataset.ctLocking = 'false';
  root.dataset.ctDragging = 'false';
  root.dataset.ctWheelDragging = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.failed = 'false';
  root.dataset.sectorCount = String(view.sectors.length);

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

  // Main Workspace: Wheel Stage + Board Column
  const workspace = document.createElement('div');
  workspace.className = 'ct-workspace';

  // Wheel Column
  const wheelCol = document.createElement('div');
  wheelCol.className = 'ct-wheel-stage';

  const wheelFrame = document.createElement('div');
  wheelFrame.className = 'ct-wheel-frame';
  wheelFrame.append(createSingleCipherWheelSvg());

  const wheelControls = createSingleWheelControls();

  const wheelGuide = document.createElement('p');
  wheelGuide.className = 'ct-wheel-guide';
  wheelGuide.textContent = 'Outer static = cipher · Drag or tap wheel to live-decode · Spin freely';

  wheelCol.append(wheelFrame, wheelControls, wheelGuide);

  // Board Column (Pool + Category Trays + Collapsible Guide)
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

  // Category Trays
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
    card.dataset.locked = String(Boolean(sec.locked));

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

    const cap = document.createElement('span');
    cap.className = 'ct-tray-cap';

    const lockBadge = document.createElement('span');
    lockBadge.className = 'ct-tray-lock-badge';
    lockBadge.textContent = 'Locked';
    lockBadge.hidden = !sec.locked;

    subRow.append(cap, lockBadge);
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

  const guidePanel = createGuidePanel();

  boardCol.append(poolSection, sectorsGrid, guidePanel);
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
        return {
          kind: 'sector',
          trayIndex: Number(z),
          swapTokenId: tokBtn.dataset.tokenId,
          el: tokBtn.closest('.ct-sector-tray'),
        };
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

function flushWheelShiftQueue(container, initialCtx, wd) {
  if (wd.dispatching || wd.queuedShift === null) return;
  const nextShift = wd.queuedShift;
  wd.queuedShift = null;
  if (nextShift === wd.lastCommittedShift) return;
  wd.dispatching = true;
  const ctx = getLatestCtx(container, initialCtx);
  Promise.resolve(
    ctx.dispatch({
      type: 'SET_SHIFT',
      shift: nextShift,
    }),
  )
    .then((out) => {
      if (out?.accepted) wd.lastCommittedShift = nextShift;
    })
    .finally(() => {
      wd.dispatching = false;
      if (wd.queuedShift !== null) {
        flushWheelShiftQueue(container, initialCtx, wd);
      }
    });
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

  const clearWheelDragVisuals = (curUi) => {
    const wd = curUi.wheelDrag;
    if (!wd) return;
    if (wd.ringEl) {
      delete wd.ringEl.dataset.dragging;
      wd.ringEl.style.transform = `rotate(${curUi.angleDeg.toFixed(2)}deg)`;
    }
    root.dataset.ctWheelDragging = 'false';
  };

  root.addEventListener('pointerdown', (event) => {
    const curUi = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingAction || ctx.complete) return;
    if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return;

    // 1. Direct ring pointer-drag rotation on SVG wheel
    const wheelSvg = event.target.closest?.('#ct-wheel-svg');
    if (wheelSvg && !event.target.closest?.('.ct-wheel-hub')) {
      const latestView = container.__ctLastView;
      const ringEl = root.querySelector('#ct-wheel-ring');
      const rect = wheelSvg.getBoundingClientRect();
      if (ringEl && rect.width > 0 && rect.height > 0) {
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const startShift = latestView?.shift ?? 0;
        const startAngleDeg = curUi.angleDeg;
        const startPointerAngle = Math.atan2(event.clientY - centerY, event.clientX - centerX) * (180 / Math.PI);
        curUi.wheelDrag = {
          pointerId: event.pointerId,
          ringEl,
          wheelSvg,
          centerX,
          centerY,
          startX: event.clientX,
          startY: event.clientY,
          lastPointerAngle: startPointerAngle,
          accumAngle: 0,
          startShift,
          startAngleDeg,
          lastQueuedShift: startShift,
          lastCommittedShift: startShift,
          queuedShift: null,
          dispatching: false,
          dragging: false,
        };
      }
      return;
    }

    // 2. Token badge drag-and-drop
    const tokBtn = event.target.closest?.('.ct-token-btn');
    if (!tokBtn || tokBtn.disabled) return;

    const rect = tokBtn.getBoundingClientRect();
    curUi.drag = {
      pointerId: event.pointerId,
      tokenId: tokBtn.dataset.tokenId,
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

    // Handle active wheel pointer-drag rotation
    if (curUi.wheelDrag && event.pointerId === curUi.wheelDrag.pointerId) {
      const wd = curUi.wheelDrag;
      const pointerAngle = Math.atan2(event.clientY - wd.centerY, event.clientX - wd.centerX) * (180 / Math.PI);
      let delta = pointerAngle - wd.lastPointerAngle;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      wd.accumAngle += delta;
      wd.lastPointerAngle = pointerAngle;

      if (!wd.dragging) {
        const dist = Math.hypot(event.clientX - wd.startX, event.clientY - wd.startY);
        if (dist < 5) return;
        wd.dragging = true;
        wd.ringEl.dataset.dragging = 'true';
        root.dataset.ctWheelDragging = 'true';
        try {
          wd.wheelSvg.setPointerCapture?.(event.pointerId);
        } catch {
          // Synthetic pointer events without active capture id
        }
      }

      const liveDeg = wd.startAngleDeg + wd.accumAngle;
      wd.ringEl.style.transform = `rotate(${liveDeg.toFixed(2)}deg)`;

      const stepDelta = Math.round(wd.accumAngle / STEP_DEG);
      const targetShift = ((wd.startShift + stepDelta) % 26 + 26) % 26;
      if (targetShift !== wd.lastQueuedShift) {
        wd.lastQueuedShift = targetShift;
        wd.queuedShift = targetShift;
        curUi.localWarning = '';
        flushWheelShiftQueue(container, initialCtx, wd);
      }
      return;
    }

    // Handle active badge drag-and-drop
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
      const targetLocked = target.kind === 'sector' && target.el.dataset.locked === 'true';
      const valid = target.kind === 'pool' || (target.kind === 'sector' && !targetLocked);
      target.el.dataset.dropHover = valid ? 'valid' : 'invalid';
      curUi.drag.lastTarget = target;
    }
  };

  const handlePointerUp = async (event) => {
    if (!root.isConnected) {
      cleanupPointerListeners();
      return;
    }
    const curUi = getUiState(container);

    if (curUi.wheelDrag && event.pointerId === curUi.wheelDrag.pointerId) {
      const wd = curUi.wheelDrag;
      try {
        wd.wheelSvg.releasePointerCapture?.(event.pointerId);
      } catch {
        // Ignore if not captured
      }
      if (wd.dragging) {
        curUi.suppressWheelClickUntil = Date.now() + 90;
        curUi.suppressWheelWedgeIdx =
          event.target.closest?.('.ct-wheel-wedge[data-wheel-letter-idx]')?.dataset?.wheelLetterIdx ?? null;
      }
      curUi.wheelDrag = null;
      clearWheelDragVisuals({ ...curUi, wheelDrag: wd });
      const latestView = container.__ctLastView;
      if (latestView) {
        syncWheelAndDial(root, latestView, curUi, getLatestCtx(container, initialCtx));
      }
      return;
    }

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

    if (target.kind === 'sector' && Number.isInteger(target.trayIndex) && target.el?.dataset?.locked !== 'true') {
      curUi.activeTrayIndex = target.trayIndex;
    }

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
    if (curUi.wheelDrag && (event.pointerId === undefined || event.pointerId === curUi.wheelDrag.pointerId)) {
      const wd = curUi.wheelDrag;
      try {
        wd.wheelSvg.releasePointerCapture?.(event.pointerId);
      } catch {
        // Ignore
      }
      curUi.wheelDrag = null;
      clearWheelDragVisuals({ ...curUi, wheelDrag: wd });
    }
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

    // Direct 1-click sector jump on static A-Z outer reference rim
    const wedge = event.target.closest?.('.ct-wheel-wedge[data-wheel-letter-idx]');
    if (wedge) {
      if (
        Date.now() < curUi.suppressWheelClickUntil &&
        curUi.suppressWheelWedgeIdx !== null &&
        wedge.dataset.wheelLetterIdx === curUi.suppressWheelWedgeIdx
      ) {
        curUi.suppressWheelWedgeIdx = null;
        return;
      }
      const targetShift = Number(wedge.dataset.wheelLetterIdx);
      if (Number.isInteger(targetShift) && targetShift >= 0 && targetShift <= 25) {
        curUi.localWarning = '';
        const out = await ctx.dispatch({
          type: 'SET_SHIFT',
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
    if (btn && !btn.disabled) {
      const action = btn.dataset.action;

      if (action === 'select-token') {
        const tokId = btn.dataset.tokenId;
        curUi.localWarning = '';
        curUi.selectedTokenId = curUi.selectedTokenId === tokId ? null : tokId;
        syncSelectionDom(root, curUi);
        syncWheelLetterHighlights(root, curUi, container.__ctLastView);
        return;
      }

      if (action === 'place-in-zone') {
        const trayIdx = Number(btn.dataset.zone);
        if (Number.isInteger(trayIdx)) {
          curUi.activeTrayIndex = trayIdx;
        }
        if (!curUi.selectedTokenId) {
          const latestView = container.__ctLastView;
          if (latestView) {
            syncActiveTrayFocus(root, latestView, curUi, ctx);
          }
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
          trayIndex: trayIdx,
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
        const dir = Number(btn.dataset.dir);
        const wheel = root.querySelector('#ct-dial-wheel');
        const curShift = Number(wheel?.getAttribute('aria-valuenow') ?? 0);
        const nextShift = ((curShift + dir) % 26 + 26) % 26;
        curUi.localWarning = '';
        const out = await ctx.dispatch({
          type: 'SET_SHIFT',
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
        curUi.pendingAction = true;
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
        curUi.localWarning = '';
        try {
          const out = await ctx.dispatch({
            type: 'CHECK_TRAYS',
            trayIndex: curUi.activeTrayIndex,
          });
          if (out && !out.accepted && out.reason) {
            curUi.localWarning = out.reason;
            updateStatusBanner(root, curUi, null);
            announceLive(root, curUi, out.reason);
          }
        } finally {
          curUi.pendingAction = false;
          const latestCtx = getLatestCtx(container, initialCtx);
          const latestView = container.__ctLastView;
          if (root.isConnected && !curUi.isAnimating && !latestCtx.complete && !latestView?.solved) {
            btn.disabled = false;
            btn.setAttribute('aria-disabled', 'false');
          }
        }
        return;
      }
    }

    // Clicking an unlocked category tray card focuses it for Lock <Active Category>
    const trayCard = event.target.closest?.('.ct-sector-tray');
    if (trayCard && trayCard.dataset.locked !== 'true') {
      const trayIdx = Number(trayCard.dataset.trayIndex);
      if (Number.isInteger(trayIdx)) {
        curUi.activeTrayIndex = trayIdx;
        const latestView = container.__ctLastView;
        if (latestView) {
          syncActiveTrayFocus(root, latestView, curUi, ctx);
        }
      }
    }
  });

  root.addEventListener('keydown', async (event) => {
    const curUi = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingAction || ctx.complete) return;

    const wedge = event.target.closest?.('.ct-wheel-wedge[data-wheel-letter-idx]');
    if (wedge) {
      const curIdx = Number(wedge.dataset.wheelLetterIdx);
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (Number.isInteger(curIdx) && curIdx >= 0 && curIdx <= 25) {
          curUi.localWarning = '';
          const out = await ctx.dispatch({
            type: 'SET_SHIFT',
            shift: curIdx,
          });
          if (out && !out.accepted && out.reason) {
            curUi.localWarning = out.reason;
            updateStatusBanner(root, curUi, null);
            announceLive(root, curUi, out.reason);
          }
        }
        return;
      }

      let nextIdx = null;
      if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
        nextIdx = (curIdx + 1) % 26;
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
        nextIdx = (curIdx + 25) % 26;
      } else if (event.key === 'Home') {
        nextIdx = 0;
      } else if (event.key === 'End') {
        nextIdx = 25;
      }
      if (nextIdx !== null && Number.isInteger(curIdx)) {
        event.preventDefault();
        for (const w of root.querySelectorAll('.ct-wheel-wedge[data-wheel-letter-idx]')) {
          w.setAttribute('tabindex', Number(w.dataset.wheelLetterIdx) === nextIdx ? '0' : '-1');
        }
        root.querySelector(`.ct-wheel-wedge[data-wheel-letter-idx="${nextIdx}"]`)?.focus();
        return;
      }
    }

    const wheel = event.target.closest?.('#ct-dial-wheel');
    if (!wheel) return;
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
    curUi.localWarning = '';
    const out = await ctx.dispatch({
      type: 'SET_SHIFT',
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
  if (!view?.complete && ui.selectedTokenId) {
    const tokBtn = root.querySelector(`#ct-token-${CSS.escape(ui.selectedTokenId)}`);
    const cipher =
      tokBtn?.querySelector('.ct-token-cipher')?.textContent ||
      tokBtn?.querySelector('.ct-token-letters')?.textContent ||
      '';
    for (const ch of cipher) {
      if (ch >= 'A' && ch <= 'Z') lit.add(ch);
    }
  }

  for (const wedge of root.querySelectorAll('.ct-wheel-wedge[data-wheel-letter]')) {
    const ch = wedge.dataset.wheelLetter;
    wedge.dataset.cipherLit = String(lit.has(ch));
  }
}

function syncSelectionDom(root, ui) {
  const selectedId = ui.selectedTokenId;
  let hasSelected = false;
  let selectedInZone = false;
  let selectedLabel = '';

  for (const btn of root.querySelectorAll('.ct-token-btn')) {
    const isSel = selectedId !== null && btn.dataset.tokenId === selectedId;
    btn.dataset.selected = String(isSel);
    btn.setAttribute('aria-pressed', String(isSel));
    if (isSel) {
      hasSelected = true;
      selectedInZone = btn.dataset.zone !== 'pool';
      selectedLabel = btn.querySelector('.ct-token-letters')?.textContent ?? '';
    }
  }

  for (const placeBtn of root.querySelectorAll('.ct-sector-tray .ct-zone-place-btn')) {
    placeBtn.textContent = hasSelected ? `Place ${selectedLabel}` : '+ Place here';
    placeBtn.dataset.ready = String(hasSelected);
  }

  const poolDropBtn = root.querySelector('#ct-pool-drop');
  if (poolDropBtn) {
    poolDropBtn.hidden = !selectedInZone;
    poolDropBtn.disabled = !selectedInZone;
  }
}

function syncActiveTrayFocus(root, view, ui, ctx) {
  const sectors = Array.isArray(view?.sectors) ? view.sectors : [];
  if (sectors.length > 0) {
    const current = sectors[ui.activeTrayIndex];
    if (!current || current.locked) {
      const nextUnlocked = sectors.findIndex((s) => !s.locked);
      ui.activeTrayIndex = nextUnlocked >= 0 ? nextUnlocked : 0;
    }
  }

  const sectorEls = root.querySelectorAll('.ct-sector-tray');
  sectors.forEach((sec, idx) => {
    const card = sectorEls[idx];
    if (!card) return;
    const isActive = Boolean(!sec.locked && idx === ui.activeTrayIndex);
    card.dataset.active = String(isActive);
  });

  const locked = Boolean(ctx?.complete || ui.isAnimating || view.solved);
  const checkBtn = root.querySelector('#ct-check-btn');
  if (checkBtn) {
    const disabled = locked || ui.pendingAction;
    checkBtn.disabled = disabled;
    checkBtn.setAttribute('aria-disabled', String(disabled));
    checkBtn.dataset.commitType = view.primaryAction;
    checkBtn.dataset.trayIndex = String(ui.activeTrayIndex);
    const activeSec = sectors[ui.activeTrayIndex];
    const lbl = checkBtn.querySelector('.ct-check-btn-label');
    if (lbl) {
      lbl.textContent = view.solved ? 'All Trays Locked' : `Lock ${activeSec?.label ?? 'Category'}`;
    }
  }
}

function syncWheelAndDial(root, view, ui, ctx) {
  const locked = Boolean(ctx?.complete || ui.isAnimating);

  if (ui.angleShift !== view.shift) {
    ui.angleDeg += shortestArcStepDelta(ui.angleShift, view.shift) * STEP_DEG;
    ui.angleShift = view.shift;
  }

  const activeShift = view.shift;
  const focusedWedge = root.querySelector('.ct-wheel-wedge:focus');
  const rovingIdx = !locked && focusedWedge
    ? Number(focusedWedge.dataset.wheelLetterIdx)
    : activeShift;

  for (const wedge of root.querySelectorAll('.ct-wheel-wedge[data-wheel-letter-idx]')) {
    const idx = Number(wedge.dataset.wheelLetterIdx);
    wedge.setAttribute('tabindex', !locked && idx === rovingIdx ? '0' : '-1');
    wedge.setAttribute('aria-disabled', String(locked));
  }

  const ringEl = root.querySelector('#ct-wheel-ring');
  if (ringEl) {
    if (!ui.wheelDrag?.dragging) {
      ringEl.style.transform = `rotate(${ui.angleDeg.toFixed(2)}deg)`;
    }
    ringEl.dataset.active = String(!locked);
  }

  // Update center hub readout
  const hubShift = root.querySelector('#ct-wheel-hub-shift');
  const hubMap = root.querySelector('#ct-wheel-hub-map');
  if (hubShift) hubShift.textContent = `+${activeShift}`;
  if (hubMap) hubMap.textContent = `${ALPHABET[activeShift]} -> A`;

  // Sync single dial control bar
  const ctrl = root.querySelector('#ct-wheel-controls');
  if (ctrl) {
    ctrl.dataset.locked = String(locked);
    const spin = ctrl.querySelector('#ct-dial-wheel');
    if (spin) {
      spin.tabIndex = locked ? -1 : 0;
      spin.setAttribute('aria-disabled', String(locked));
      spin.setAttribute('aria-valuenow', String(view.shift));
      spin.setAttribute('aria-valuetext', view.dialLabel);
      const num = spin.querySelector('.ct-dial-num');
      if (num) num.textContent = `+${view.shift}`;
    }
    for (const stepBtn of ctrl.querySelectorAll('.ct-dial-step')) {
      stepBtn.disabled = locked;
      stepBtn.setAttribute('aria-disabled', String(locked));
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
      emptyNote.textContent = view.solved ? 'All category badges locked.' : 'All badges placed.';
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

  // Sync Category Trays
  const sectorEls = root.querySelectorAll('.ct-sector-tray');
  view.sectors.forEach((sec, idx) => {
    const card = sectorEls[idx];
    if (!card) return;
    card.dataset.locked = String(Boolean(sec.locked));

    const cap = card.querySelector('.ct-tray-cap');
    if (cap) {
      cap.textContent = `${sec.count}/${sec.capacity}`;
    }

    const lockBadge = card.querySelector('.ct-tray-lock-badge');
    if (lockBadge) {
      lockBadge.hidden = !sec.locked;
    }

    const tokensList = card.querySelector('.ct-tray-tokens');
    if (tokensList) {
      tokensList.innerHTML = '';
      for (const tok of sec.tokens) {
        const btn = createTokenButton(tok, String(idx));
        const dis = locked || sec.locked;
        btn.disabled = dis;
        btn.setAttribute('aria-disabled', String(dis));
        tokensList.append(btn);
      }
    }

    const placeBtn = card.querySelector('.ct-zone-place-btn');
    if (placeBtn) {
      const isFull = sec.count >= sec.capacity;
      const hide = isFull || locked || sec.locked;
      placeBtn.hidden = hide;
      placeBtn.disabled = hide;
      placeBtn.setAttribute('aria-disabled', String(hide));
    }
  });

  if (ui.selectedTokenId) {
    const stillExists =
      view.pool.some((t) => t.id === ui.selectedTokenId) ||
      view.sectors.some((sec) => !sec.locked && sec.tokens.some((t) => t.id === ui.selectedTokenId));
    if (!stillExists) ui.selectedTokenId = null;
  }
  syncSelectionDom(root, ui);
  syncWheelLetterHighlights(root, ui, view);
}

function syncMetersAndControls(root, view, ui, ctx) {
  const spinsEl = root.querySelector('#ct-spins-summary');
  if (spinsEl) {
    spinsEl.textContent = `Checks: ${view.checks} · Par ${view.par}`;
    spinsEl.dataset.overPar = String(view.checks > view.par);
    spinsEl.dataset.low = 'false';
  }

  const placedEl = root.querySelector('#ct-placed-summary');
  if (placedEl) {
    placedEl.textContent = `Trays: ${view.lockedCount}/${view.sectors.length} locked`;
  }

  syncActiveTrayFocus(root, view, ui, ctx);
}

function updateStatusBanner(root, ui, view, { locking = false } = {}) {
  const banner = root.querySelector('#ct-status-banner');
  if (!banner) return;

  if (locking) {
    banner.dataset.visible = 'false';
    void banner.offsetWidth;
    banner.dataset.tone = 'solved';
    banner.dataset.visible = 'true';
    banner.textContent = 'All category trays locked! Every word badge and shift matches cleanly.';
    return;
  }

  if (view?.solved) {
    banner.dataset.tone = 'solved';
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
    banner.dataset.tone = view?.lockedCount > 0 ? 'unlocked' : 'idle';
    banner.dataset.visible = 'true';
    banner.textContent = ui.shiftFeedback;
    return;
  }

  if (view) {
    let tone = 'idle';
    if (view.lastCheckFailed) {
      tone = 'mismatch';
    } else if (view.lockedCount > 0) {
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

  for (const el of root.querySelectorAll('.ct-sector-tray, #ct-wheel-controls, #ct-check-btn')) {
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
  for (const el of root.querySelectorAll('.ct-sector-tray')) {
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
  syncWheelAndDial(root, view, ui, ctx);
  syncPoolAndZones(root, view, ui, ctx);
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view, { locking: true });
  announceLive(root, ui, 'All category trays locked! Every word badge and shift matches cleanly.');

  await waitMs(reducedMotion ? 250 : 600);

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  ui.isAnimating = false;
  root.dataset.ctLocking = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.failed = 'false';
  syncWheelAndDial(root, view, ui, ctx);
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
  syncWheelAndDial(root, view, ui, ctx);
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
    if (effects.includes('reset')) {
      const firstUnlocked = view.sectors.findIndex((s) => !s.locked);
      ui.activeTrayIndex = firstUnlocked >= 0 ? firstUnlocked : 0;
    }
  } else if (effects.includes('set-shift')) {
    ui.shiftFeedback = `Wheel aligned to +${view.shift} (${ALPHABET[view.shift]} -> A)`;
    announceLive(root, ui, ui.shiftFeedback);
  } else {
    ui.shiftFeedback = '';
  }

  applyActiveHint(root, ctx);

  if (effects.includes('solved')) {
    await runSolveLockBeat(root, view, ui, ctx, reducedMotion);
    return;
  }

  root.dataset.ctLocking = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.failed = 'false';
  syncWheelAndDial(root, view, ui, ctx);
  syncPoolAndZones(root, view, ui, ctx);
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view);

  if (effects.includes('tray-locked')) {
    triggerDecodeMorph(root, ui, reducedMotion);
  }
}
